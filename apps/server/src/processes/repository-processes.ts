import type { CiRun, CiRunState, PullRequestChange, RepositoryReference } from '@dashi/contracts'
import type { GithubRestFetcher, GraphqlFetcher } from '../github/types.ts'
import { pullRequestChangesQuery, pullRequestChangesSchema, workflowRunsSchema } from './schema.ts'
import type { RepositoryProcesses, WorkflowRunNode } from './types.ts'

const stateByConclusion: Record<string, CiRunState> = {
  success: 'success',
  failure: 'failure',
  timed_out: 'failure',
  startup_failure: 'failure',
  cancelled: 'cancelled',
}

/**
 * Tells how a workflow run is doing from GitHub's status and conclusion.
 * @param status The run's status, such as queued or completed.
 * @param conclusion The run's conclusion once completed.
 * @returns The state to show; a skipped or neutral run is neither a success nor a failure.
 */
export const ciRunStateOf = (status: string | null, conclusion: string | null): CiRunState =>
  status !== 'completed' ? 'running' : (stateByConclusion[conclusion ?? ''] ?? 'other')

const ciRunFrom = (node: WorkflowRunNode, repository: RepositoryReference, pullRequests: PullRequestChange[]): CiRun => {
  const state = ciRunStateOf(node.status, node.conclusion)
  return {
    runId: node.id,
    repository,
    workflow: node.name ?? 'Workflow',
    title: node.display_title,
    url: node.html_url,
    event: node.event,
    branch: node.head_branch,
    // GitHub names no pull request once it is merged, so its branch finds it then.
    pullRequestNumber:
      node.pull_requests?.[0]?.number ?? pullRequests.find((pullRequest) => pullRequest.branch === node.head_branch)?.number ?? null,
    state,
    startedAt: node.run_started_at ?? node.created_at,
    endedAt: state === 'running' ? null : node.updated_at,
  }
}

const readPullRequestChanges = async (fetchGraphql: GraphqlFetcher, repository: RepositoryReference): Promise<PullRequestChange[]> => {
  const parsedResponse = pullRequestChangesSchema.safeParse(
    await fetchGraphql(pullRequestChangesQuery, { owner: repository.owner, name: repository.name }),
  )
  if (!parsedResponse.success) throw new Error('unexpected GitHub response')
  return parsedResponse.data.data.repository.pullRequests.nodes.map((node) => ({
    repository,
    number: node.number,
    branch: node.headRefName,
    lines: { added: node.additions, removed: node.deletions },
  }))
}

const readWorkflowRuns = async (fetchRest: GithubRestFetcher, repository: RepositoryReference, since: string): Promise<WorkflowRunNode[]> => {
  const createdSince = encodeURIComponent(`>=${since.slice(0, 19)}Z`)
  const response = await fetchRest(`/repos/${repository.owner}/${repository.name}/actions/runs?per_page=100&created=${createdSince}`)
  if (!response.ok) throw new Error(`GitHub answered ${response.status}`)
  const parsedRuns = workflowRunsSchema.safeParse(await response.json())
  if (!parsedRuns.success) throw new Error('unexpected GitHub response')
  return parsedRuns.data.workflow_runs
}

const problemOf = (subject: string, repository: RepositoryReference, outcome: PromiseSettledResult<unknown>): string[] =>
  outcome.status === 'fulfilled'
    ? []
    : [`${repository.owner}/${repository.name}: ${subject} could not be read, ${outcome.reason instanceof Error ? outcome.reason.message : 'unknown error'}`]

/**
 * Reads a repository's recent workflow runs and what its pull requests change. Either can fail
 * without losing the other; the failure is named in the problems.
 * @param fetchRest The GitHub REST caller, holding the reader's token.
 * @param fetchGraphql The GitHub GraphQL caller, holding the same token.
 * @param repository The repository.
 * @param since The earliest run to read; GitHub answers the newest 100 after it.
 * @returns The runs, newest first, the pull requests and the problems.
 */
export const fetchRepositoryProcesses = async (
  fetchRest: GithubRestFetcher,
  fetchGraphql: GraphqlFetcher,
  repository: RepositoryReference,
  since: string,
): Promise<RepositoryProcesses> => {
  const [runsOutcome, pullRequestsOutcome] = await Promise.allSettled([
    readWorkflowRuns(fetchRest, repository, since),
    readPullRequestChanges(fetchGraphql, repository),
  ])
  const pullRequests = pullRequestsOutcome.status === 'fulfilled' ? pullRequestsOutcome.value : []
  const runNodes = runsOutcome.status === 'fulfilled' ? runsOutcome.value : []
  return {
    ciRuns: runNodes.map((node) => ciRunFrom(node, repository, pullRequests)),
    pullRequests,
    problems: [...problemOf('CI runs', repository, runsOutcome), ...problemOf('pull requests', repository, pullRequestsOutcome)],
  }
}
