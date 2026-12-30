import type { z } from 'zod'
import type { CiRun, PullRequestChange } from '@dashi/contracts'
import type { ActivityDependencies, UsageStart } from '../activity/types.ts'
import type { DashboardSession } from '../auth/types.ts'
import type { GithubRestFetcher, GraphqlFetcher } from '../github/types.ts'
import type { RepositoryStore } from '../repos/types.ts'
import type { workflowRunsSchema } from './schema.ts'

export type WorkflowRunNode = z.infer<typeof workflowRunsSchema>['workflow_runs'][number]

export interface RepositoryProcesses {
  ciRuns: CiRun[]
  pullRequests: PullRequestChange[]
  problems: string[]
}

export interface ProcessesDependencies {
  activity: ActivityDependencies
  repositories: RepositoryStore
  listStartsSince: (since: string) => UsageStart[]
  githubTokenOf: (session: DashboardSession | null) => string | null
  createGithubRestFetcher: (token: string) => GithubRestFetcher
  createGraphqlFetcher: (token: string) => GraphqlFetcher
  cacheMilliseconds: number
  now: () => number
}
