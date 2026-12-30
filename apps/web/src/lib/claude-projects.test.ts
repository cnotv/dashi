import { describe, expect, it } from 'vitest'
import { sampleSessionsOverview } from '@/demo/sample-activity'
import { claudeProjectGroupsFrom, claudeProjectUrl } from './claude-projects'

const { sessions } = sampleSessionsOverview(168, Date.parse('2026-12-30T12:00:00.000Z'))

describe('claudeProjectGroupsFrom', () => {
  it('groups threads by project, the latest active first, and leaves other sessions out', () => {
    const groups = claudeProjectGroupsFrom(sessions)
    expect(groups.map(({ name, ongoingCount, waitingCount }) => ({ name, ongoingCount, waitingCount }))).toEqual([
      { name: 'Example app', ongoingCount: 2, waitingCount: 1 },
      { name: 'Shared tooling', ongoingCount: 0, waitingCount: 0 },
    ])
    expect(groups.flatMap((group) => group.sessions).every((session) => session.project !== null)).toBe(true)
  })

  it("adds up a project's tokens and cost", () => {
    const [group] = claudeProjectGroupsFrom(sessions)
    expect(group?.totalTokens).toBe(group?.sessions.reduce((total, session) => total + session.tokens.total, 0))
    expect(group?.cost.usd).toBeCloseTo(group?.sessions.reduce((total, session) => total + session.cost.usd, 0) ?? 0)
  })

  it('names a project after the latest thread that knows its name', () => {
    const threadOf = (sessionId: string, name: string | null, lastEventAt: string) =>
      sessions.slice(0, 1).map((session) => ({ ...session, sessionId, lastEventAt, project: { projectId: 'chan_1', name, threadId: null } }))
    const renamed = [...threadOf('a', 'Old name', '2026-12-29T00:00:00Z'), ...threadOf('b', 'New name', '2026-12-30T00:00:00Z'), ...threadOf('c', null, '2026-12-30T01:00:00Z')]
    expect(claudeProjectGroupsFrom(renamed)[0]?.name).toBe('New name')
    expect(claudeProjectGroupsFrom(threadOf('c', null, '2026-12-30T01:00:00Z'))[0]?.name).toBe('Unnamed project')
  })
})

describe('claudeProjectUrl', () => {
  it('opens the project, or one of its threads', () => {
    expect(claudeProjectUrl({ projectId: 'chan_1', threadId: null })).toBe('https://claude.ai/code/project/chan_1')
    expect(claudeProjectUrl({ projectId: 'chan_1', threadId: 'cmsg_2' })).toBe('https://claude.ai/code/project/chan_1?thread=cmsg_2')
  })
})
