import type { AgentSessionSummary, ClaudeProject } from '@dashi/contracts'
import { addCosts } from './presentation'
import { isOngoing } from './session-timeline'
import type { ClaudeProjectGroup } from './types'

type ProjectSession = AgentSessionSummary & { project: ClaudeProject }

const isProjectSession = (session: AgentSessionSummary): session is ProjectSession => session.project !== null

/**
 * Builds the address of a project in Claude, or of one of its threads.
 * @param project The project, with the thread to open if any.
 * @returns The claude.ai address.
 */
export const claudeProjectUrl = ({ projectId, threadId }: Pick<ClaudeProject, 'projectId' | 'threadId'>): string =>
  `https://claude.ai/code/project/${projectId}${threadId === null ? '' : `?thread=${threadId}`}`

const byLatestActivity = (first: { lastEventAt: string }, second: { lastEventAt: string }): number =>
  second.lastEventAt.localeCompare(first.lastEventAt)

const groupOf = (projectId: string, sessions: ProjectSession[]): ClaudeProjectGroup => {
  const latestFirst = [...sessions].sort(byLatestActivity)
  return {
    projectId,
    // A project can be renamed, so the latest thread that carries a name knows best.
    name: latestFirst.find((session) => session.project.name !== null)?.project.name ?? 'Unnamed project',
    sessions,
    lastEventAt: latestFirst[0]?.lastEventAt ?? '',
    ongoingCount: sessions.filter(isOngoing).length,
    waitingCount: sessions.filter((session) => session.state === 'waiting').length,
    totalTokens: sessions.reduce((total, session) => total + session.tokens.total, 0),
    cost: sessions.map((session) => session.cost).reduce(addCosts, { usd: 0, unpricedTokens: 0 }),
  }
}

/**
 * Groups the sessions that work for a Claude project by that project.
 * @param sessions Every session in the window; the ones outside a project are left out.
 * @returns The projects, the latest active first, each with its sessions in the order they came.
 */
export const claudeProjectGroupsFrom = (sessions: AgentSessionSummary[]): ClaudeProjectGroup[] => {
  const projectSessions = sessions.filter(isProjectSession)
  return [...new Set(projectSessions.map((session) => session.project.projectId))]
    .map((projectId) => groupOf(projectId, projectSessions.filter((session) => session.project.projectId === projectId)))
    .sort(byLatestActivity)
}
