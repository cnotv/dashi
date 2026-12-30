import type { AgentSessionSummary, CiRun, LineTotals, ProcessesReport, PullRequestChange, RepositoryReference } from '@dashi/contracts'
import {
  ciRunStateColors,
  ciRunStateLabels,
  providerLabels,
  repositoryKey,
  sessionStateColors,
  sessionStateLabels,
} from './presentation'
import { sessionLabel } from './session-timeline'
import type { ProcessFilters, ProcessRow, ProcessTotals } from './types'

const isSameRepository = (first: RepositoryReference, second: RepositoryReference): boolean =>
  repositoryKey(first).toLowerCase() === repositoryKey(second).toLowerCase()

const elapsedBetween = (startedAt: string, endedAt: string): number => Math.max(0, Date.parse(endedAt) - Date.parse(startedAt))

const pullRequestOfBranch = (
  pullRequests: PullRequestChange[],
  repository: RepositoryReference | null,
  branch: string | null,
): PullRequestChange | undefined =>
  repository === null || branch === null
    ? undefined
    : pullRequests.find((pullRequest) => pullRequest.branch === branch && isSameRepository(pullRequest.repository, repository))

const sessionRow = (session: AgentSessionSummary, pullRequests: PullRequestChange[]): ProcessRow => {
  const pullRequest = pullRequestOfBranch(pullRequests, session.repository, session.branch)
  return {
    rowKey: `agent:${session.sessionId}`,
    kind: 'agent',
    title: sessionLabel(session),
    url: null,
    repository: session.repository,
    branch: session.branch,
    pullRequestNumber: pullRequest?.number ?? null,
    runBy: providerLabels[session.provider],
    skills: session.skills,
    subagents: session.subagents,
    statusLabel: sessionStateLabels[session.state],
    statusColor: sessionStateColors[session.state],
    startedAt: session.startedAt,
    durationMilliseconds: elapsedBetween(session.startedAt, session.lastEventAt),
    lines: session.lines,
    pullRequestLines: pullRequest?.lines ?? null,
    // Only Claude Code reports errors; a zero for the others would read as a clean run.
    errorCount: session.provider === 'claude' ? session.errorCount : null,
    // Codex reports no tokens, so it has no cost to show rather than a cost of zero.
    cost: session.provider === 'codex' ? null : session.cost,
    hasProblem: session.errorCount > 0,
  }
}

const ciRow = (run: CiRun, pullRequests: PullRequestChange[], generatedAt: string): ProcessRow => ({
  rowKey: `ci:${run.runId}`,
  kind: 'ci',
  title: run.title,
  url: run.url,
  repository: run.repository,
  branch: run.branch,
  pullRequestNumber: run.pullRequestNumber,
  runBy: run.workflow,
  skills: [],
  subagents: [],
  statusLabel: ciRunStateLabels[run.state],
  statusColor: ciRunStateColors[run.state],
  startedAt: run.startedAt,
  durationMilliseconds: elapsedBetween(run.startedAt, run.endedAt ?? generatedAt),
  lines: null,
  pullRequestLines:
    pullRequests.find((pullRequest) => pullRequest.number === run.pullRequestNumber && isSameRepository(pullRequest.repository, run.repository))
      ?.lines ?? null,
  errorCount: null,
  cost: null,
  hasProblem: run.state === 'failure',
})

/**
 * Puts agent sessions and CI runs in one list, each tied to the pull request of its branch.
 * @param report The processes the server answered.
 * @returns The rows, the latest start first.
 */
export const processRowsFrom = (report: ProcessesReport): ProcessRow[] =>
  [
    ...report.sessions.map((session) => sessionRow(session, report.pullRequests)),
    ...report.ciRuns.map((run) => ciRow(run, report.pullRequests, report.generatedAt)),
  ].sort((first, second) => Date.parse(second.startedAt) - Date.parse(first.startedAt))

/**
 * Keeps the rows the filters ask for.
 * @param rows Every row.
 * @param filters The kind, the repository, and whether only failures and errors count.
 * @returns The rows left.
 */
export const filterProcessRows = (rows: ProcessRow[], filters: ProcessFilters): ProcessRow[] =>
  rows.filter(
    (row) =>
      (filters.kind === 'all' || row.kind === filters.kind) &&
      (filters.repositoryKey === null || (row.repository !== null && repositoryKey(row.repository) === filters.repositoryKey)) &&
      (!filters.onlyProblems || row.hasProblem),
  )

const addLines = (first: LineTotals, second: LineTotals | null): LineTotals => ({
  added: first.added + (second?.added ?? 0),
  removed: first.removed + (second?.removed ?? 0),
})

/**
 * Adds up the rows for the headline numbers. A run still going counts as neither passed nor failed.
 * @param rows The rows shown.
 * @returns The totals.
 */
export const processTotalsOf = (rows: ProcessRow[]): ProcessTotals =>
  rows.reduce<ProcessTotals>(
    (totals, row) => ({
      sessionCount: totals.sessionCount + (row.kind === 'agent' ? 1 : 0),
      ciRunCount: totals.ciRunCount + (row.kind === 'ci' ? 1 : 0),
      failedCiRunCount: totals.failedCiRunCount + (row.statusLabel === ciRunStateLabels.failure ? 1 : 0),
      finishedCiRunCount:
        totals.finishedCiRunCount + ([ciRunStateLabels.failure, ciRunStateLabels.success].includes(row.statusLabel) ? 1 : 0),
      errorCount: totals.errorCount + (row.errorCount ?? 0),
      lines: addLines(totals.lines, row.lines),
      cost: {
        usd: totals.cost.usd + (row.cost?.usd ?? 0),
        unpricedTokens: totals.cost.unpricedTokens + (row.cost?.unpricedTokens ?? 0),
      },
    }),
    {
      sessionCount: 0,
      ciRunCount: 0,
      failedCiRunCount: 0,
      finishedCiRunCount: 0,
      errorCount: 0,
      lines: { added: 0, removed: 0 },
      cost: { usd: 0, unpricedTokens: 0 },
    },
  )
