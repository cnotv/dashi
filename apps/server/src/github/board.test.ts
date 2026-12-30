import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { fetchRepositoryBoard } from './board.ts'
import { loadAgentRouting } from './agent-routing.ts'
import boardResponseFixture from './fixtures/board-response.json' with { type: 'json' }

const repository = { owner: 'cnotv', name: 'generative-art' }
const routing = loadAgentRouting(fileURLToPath(new URL('../../../../config/agent-routing.json', import.meta.url)))

describe('fetchRepositoryBoard', () => {
  it('maps a GitHub response into columns', async () => {
    const board = await fetchRepositoryBoard(async () => boardResponseFixture, repository, routing)
    const cardsByStatus = Object.fromEntries(board.columns.map((column) => [column.status, column.cards]))

    expect(cardsByStatus['no-pull-request']?.map((card) => card.issues.map((issue) => issue.number))).toEqual([[10]])
    expect(
      cardsByStatus['no-pull-request']?.[0]?.tickets.map((ticket) => [ticket.issue.number, ticket.pullRequest?.number ?? null]),
    ).toEqual([
      [12, null],
      [7, 30],
    ])
    expect(cardsByStatus['checks-failing']?.map((card) => card.issues.map((issue) => issue.number))).toEqual([[7]])

    const failingPullRequest = cardsByStatus['checks-failing']?.[0]?.pullRequest
    expect(failingPullRequest?.headSha).toBe('0123abcd')
    expect(failingPullRequest?.gates).toEqual([
      { name: 'lint', state: 'success', url: 'https://github.com/cnotv/generative-art/runs/1' },
      { name: 'test', state: 'failure', url: 'https://github.com/cnotv/generative-art/runs/2' },
      { name: 'deploy/netlify', state: 'pending', url: 'https://app.netlify.com/x' },
    ])
    expect(failingPullRequest?.gateSummary.overallState).toBe('failing')
    expect(cardsByStatus['draft']?.map((card) => card.pullRequest?.number)).toEqual([31])
    expect(
      cardsByStatus['closed']?.map((card) => card.issues.map((issue) => [issue.number, issue.closedAt, issue.linkedPullRequestNumbers])),
    ).toEqual([[[4, '2026-09-20T10:00:00Z', [3, 5]]]])
  })

  it("reads each issue's epic, sub-issues and blockers with their state", async () => {
    const board = await fetchRepositoryBoard(async () => boardResponseFixture, repository, routing)
    const issues = board.columns.flatMap((column) => column.cards.flatMap((card) => [...card.issues, ...card.tickets.map((ticket) => ticket.issue)]))
    const issueOf = (issueNumber: number) => issues.find((issue) => issue.number === issueNumber)

    expect(issueOf(12)?.parent).toEqual({ number: 10, title: 'Epic: camera presets', url: 'https://github.com/cnotv/generative-art/issues/10' })
    expect(issueOf(12)?.blockedBy.map((blocker) => [blocker.number, blocker.state])).toEqual([
      [7, 'open'],
      [4, 'closed'],
    ])
    expect(issueOf(7)?.blockedBy.map((blocker) => [blocker.number, blocker.state])).toEqual([[4, 'closed']])
    expect(issueOf(10)?.parent).toBeNull()
    expect(issueOf(10)?.subIssues.map((subIssue) => [subIssue.number, subIssue.state])).toEqual([
      [12, 'open'],
      [7, 'open'],
      [4, 'closed'],
    ])
  })

  it("reads each ticket's Agent: line and keeps a wrong one as a problem", async () => {
    const board = await fetchRepositoryBoard(async () => boardResponseFixture, repository, routing)
    const issues = board.columns.flatMap((column) => column.cards.flatMap((card) => [...card.issues, ...card.tickets.map((ticket) => ticket.issue)]))
    const lineOf = (issueNumber: number) => issues.find((issue) => issue.number === issueNumber)?.agentLine

    expect(lineOf(12)).toEqual({ state: 'set', choice: { agent: 'claude', target: 'laptop-headless', model: 'sonnet' } })
    expect(lineOf(7)).toMatchObject({ state: 'invalid', text: 'Agent: gemini laptop-headless', problem: expect.stringContaining('gemini') })
    expect(lineOf(10)).toMatchObject({ state: 'proposed', choice: { agent: 'claude', target: 'laptop-headless', model: 'sonnet' } })
  })

  it('rejects an issue whose blocker has an unknown state', async () => {
    const brokenResponse = structuredClone(boardResponseFixture)
    const firstIssue = brokenResponse.data.repository.issues.nodes[0]
    if (firstIssue === undefined) throw new Error('fixture has no issue')
    firstIssue.blockedBy.nodes[0] = { number: 7, title: 'x', url: 'https://github.com/o/r/issues/7', state: 'MERGED' }
    await expect(fetchRepositoryBoard(async () => brokenResponse, repository, routing)).rejects.toThrow('Unexpected GitHub response')
  })

  it("keeps a closed issue's merged pull request, with its preview, and ignores one that was never merged", async () => {
    const board = await fetchRepositoryBoard(async () => boardResponseFixture, repository, routing)
    const closedPullRequest = board.columns.find((column) => column.status === 'closed')?.cards[0]?.pullRequest
    expect(closedPullRequest?.number).toBe(5)
    expect(closedPullRequest?.headSha).toBe('feedface')
    expect(closedPullRequest?.previewUrl).toBe('https://deploy-preview-5--cnotv-generative-art.netlify.app/stats')
  })

  it('passes owner and name as variables, never inside the query text', async () => {
    const receivedVariables: Record<string, string | number>[] = []
    await fetchRepositoryBoard(async (_query, variables) => {
      receivedVariables.push(variables)
      return boardResponseFixture
    }, repository, routing)
    expect(receivedVariables).toEqual([{ owner: 'cnotv', name: 'generative-art' }])
  })

  it("passes on GitHub's reason when it cannot see the repository", async () => {
    const notFoundResponse = {
      data: { repository: null },
      errors: [{ type: 'NOT_FOUND', message: "Could not resolve to a Repository with the name 'cnotv/generative-art'." }],
    }
    await expect(fetchRepositoryBoard(async () => notFoundResponse, repository, routing)).rejects.toThrow(
      "Could not resolve to a Repository with the name 'cnotv/generative-art'. Check that cnotv/generative-art is the repository's current name",
    )
  })

  it('rejects a response of the wrong shape', async () => {
    await expect(fetchRepositoryBoard(async () => ({ data: { repository: null } }), repository, routing)).rejects.toThrow(
      'Unexpected GitHub response',
    )
  })
})
