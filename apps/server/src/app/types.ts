import type { ActivityDependencies } from '../activity/types.ts'
import type { AuthDependencies, DashboardSession } from '../auth/types.ts'
import type { DesignoConnectionStore, DesignoFetcher } from '../designo/types.ts'
import type { AgentRouting } from '../github/agent-routing.ts'
import type { GithubRestFetcher, GithubRestRequest, GraphqlFetcher } from '../github/types.ts'
import type { NetlifyFetcher } from '../netlify/types.ts'
import type { RepositoryStore } from '../repos/types.ts'
import type { SessionStartServices } from '../session-starts/types.ts'
import type { SecretDefinitionWithTester, SecretTestRunner, Vault } from '../secrets/types.ts'

export interface AppDependencies {
  vault: Vault
  auth: AuthDependencies
  activity: ActivityDependencies
  sessionStarts: SessionStartServices
  repositories: RepositoryStore
  agentRouting: AgentRouting
  secretDefinitions: SecretDefinitionWithTester[]
  testSecret: SecretTestRunner
  createGraphqlFetcher: (token: string) => GraphqlFetcher
  createGithubRestFetcher: (token: string) => GithubRestFetcher
  createNetlifyFetcher: (token: string) => NetlifyFetcher
  designoConnectionStore: DesignoConnectionStore
  fetchDesigno: DesignoFetcher
  mediaCacheDirectory: string
  cliScriptPath: string
  openCodeReporterPath: string
  // Where the browser reaches Dashi, which is where Designo sends it back to.
  publicUrl: string
  allowedHostNames: string[]
  boardCacheMilliseconds: number
  now: () => number
}

export interface AppEnvironment {
  Variables: { session: DashboardSession | null }
}

export interface ReceivedRestRequest extends GithubRestRequest {
  path: string
}

// One of Dashi's files a machine downloads: the route it is served at, where it is on disk, the
// name it is saved under, and its path in the repository, shown so it can be read before it runs.
export interface ServedScript {
  path: string
  filePath: string
  fileName: string
  sourcePath: string
}
