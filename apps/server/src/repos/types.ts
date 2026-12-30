import type { RepositoryChoice, RepositoryReference } from '@dashi/contracts'
import type { DashboardSession } from '../auth/types.ts'
import type { GithubRestFetcher } from '../github/types.ts'

export interface RepositoryStore {
  // The repositories the board, starts and CI runs cover.
  listMonitored: () => RepositoryReference[]
  // Every repository ever listed, the ones turned off included.
  listChoices: () => RepositoryChoice[]
  setMonitored: (repository: RepositoryReference, isMonitored: boolean) => void
}

export interface RepositoryRouteDependencies {
  repositories: RepositoryStore
  githubTokenOf: (session: DashboardSession | null) => string | null
  createGithubRestFetcher: (token: string) => GithubRestFetcher
}

export type AccessibleRepositories = { ok: true; repositories: RepositoryReference[] } | { ok: false; message: string }
