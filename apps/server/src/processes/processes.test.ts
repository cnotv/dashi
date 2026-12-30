import { describe, expect, it } from 'vitest'
import { createTestApp, getRequest } from '../app/test-app.ts'
import { ciRunStateOf } from './repository-processes.ts'

const now = Date.parse('2026-12-30T12:00:00.000Z')
const runsPath = `/repos/cnotv/generative-art/actions/runs?per_page=100&created=${encodeURIComponent('>=2026-12-29T12:00:00Z')}`

const workflowRun = (overrides: Record<string, unknown> = {}) => ({
  id: 1,
  name: 'CI',
  display_title: 'feat: a scene',
  html_url: 'https://github.com/cnotv/generative-art/actions/runs/1',
  event: 'pull_request',
  status: 'completed',
  conclusion: 'failure',
  head_branch: 'feat/4-scene',
  created_at: '2026-12-30T10:00:00Z',
  run_started_at: '2026-12-30T10:00:05Z',
  updated_at: '2026-12-30T10:04:05Z',
  pull_requests: [],
  ...overrides,
})

const pullRequestsAnswer = {
  data: { repository: { pullRequests: { nodes: [{ number: 9, headRefName: 'feat/4-scene', additions: 120, deletions: 30 }] } } },
}

describe('ciRunStateOf', () => {
  it('counts a timeout as a failure and a skipped run as neither', () => {
    expect(ciRunStateOf('in_progress', null)).toBe('running')
    expect(ciRunStateOf('completed', 'success')).toBe('success')
    expect(ciRunStateOf('completed', 'timed_out')).toBe('failure')
    expect(ciRunStateOf('completed', 'cancelled')).toBe('cancelled')
    expect(ciRunStateOf('completed', 'skipped')).toBe('other')
  })
})

describe('GET /api/processes', () => {
  it('lists CI runs with their pull request, found by branch, and asks GitHub once per cache period', async () => {
    const { app, vault, receivedRestRequests } = createTestApp(
      { createGraphqlFetcher: () => async () => pullRequestsAnswer },
      {},
      { now },
      { [runsPath]: Response.json({ workflow_runs: [workflowRun(), workflowRun({ id: 2, status: 'in_progress', conclusion: null })] }) },
    )
    vault.addSecretEntry('github-token', '', 'ghp_example')
    const report = await (await app.request(getRequest('/api/processes'))).json()
    expect(report).toMatchObject({
      problems: [],
      ciRuns: [
        { runId: 1, workflow: 'CI', state: 'failure', pullRequestNumber: 9, startedAt: '2026-12-30T10:00:05Z', endedAt: '2026-12-30T10:04:05Z' },
        { runId: 2, state: 'running', endedAt: null },
      ],
      pullRequests: [{ number: 9, branch: 'feat/4-scene', lines: { added: 120, removed: 30 } }],
    })
    await app.request(getRequest('/api/processes'))
    expect(receivedRestRequests).toHaveLength(1)
  })

  it('keeps what it can read and names what it cannot', async () => {
    const { app, vault } = createTestApp({ createGraphqlFetcher: () => async () => pullRequestsAnswer }, {}, { now })
    vault.addSecretEntry('github-token', '', 'ghp_example')
    const report = await (await app.request(getRequest('/api/processes'))).json()
    expect(report).toMatchObject({
      problems: ['cnotv/generative-art: CI runs could not be read, GitHub answered 404'],
      pullRequests: [{ number: 9 }],
    })
  })

  it('answers with the sessions alone when nobody is signed in, and needs a session in cloud mode', async () => {
    const report = await (await createTestApp().app.request(getRequest('/api/processes'))).json()
    expect(report).toMatchObject({ ciRuns: [], problems: [expect.stringContaining('Sign in with GitHub')] })
    expect((await createTestApp({}, { signInRequired: true }).app.request(getRequest('/api/processes'))).status).toBe(401)
  })
})
