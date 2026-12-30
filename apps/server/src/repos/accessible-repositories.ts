import { z } from 'zod'
import type { RepositoryReference } from '@dashi/contracts'
import type { GithubRestFetcher } from '../github/types.ts'
import type { AccessibleRepositories } from './types.ts'

const pageSize = 100
// A thousand repositories; past that a repository can still be added by name.
const maximumPages = 10

const repositoryNodeSchema = z.object({ name: z.string(), owner: z.object({ login: z.string() }) })
const repositoryPageSchema = z.array(repositoryNodeSchema)
const installationsSchema = z.object({ installations: z.array(z.object({ id: z.number() })) })
const installationRepositoriesSchema = z.object({ repositories: repositoryPageSchema })

const referenceOf = (node: z.infer<typeof repositoryNodeSchema>): RepositoryReference => ({ owner: node.owner.login, name: node.name })

const readJson = async <Value>(fetchRest: GithubRestFetcher, path: string, schema: z.ZodType<Value>): Promise<Value> => {
  const response = await fetchRest(path)
  if (!response.ok) throw new Error(`GitHub answered ${response.status}`)
  return schema.parse(await response.json())
}

const readPages = async (
  readPage: (page: number) => Promise<z.infer<typeof repositoryPageSchema>>,
  page = 1,
): Promise<RepositoryReference[]> => {
  const nodes = await readPage(page)
  const laterRepositories = nodes.length === pageSize && page < maximumPages ? await readPages(readPage, page + 1) : []
  return [...nodes.map(referenceOf), ...laterRepositories]
}

const readInstalledRepositories = async (fetchRest: GithubRestFetcher): Promise<RepositoryReference[]> => {
  const { installations } = await readJson(fetchRest, `/user/installations?per_page=${pageSize}`, installationsSchema)
  const repositoriesByInstallation = await Promise.all(
    installations.map((installation) =>
      readPages(async (page) => {
        const path = `/user/installations/${installation.id}/repositories?per_page=${pageSize}&page=${page}`
        return (await readJson(fetchRest, path, installationRepositoriesSchema)).repositories
      }),
    ),
  )
  return repositoriesByInstallation.flat()
}

/**
 * Lists the repositories the reader's GitHub token can see. A signed-in user's token only sees
 * those the GitHub App is installed on, which GitHub lists by installation; a stored personal
 * token has no installations and lists them directly.
 * @param fetchRest The GitHub REST caller, holding the reader's token.
 * @param isSignedIn Whether the token comes from the GitHub sign-in.
 * @returns The repositories, or why GitHub would not list them.
 */
export const fetchAccessibleRepositories = async (fetchRest: GithubRestFetcher, isSignedIn: boolean): Promise<AccessibleRepositories> => {
  try {
    const repositories = isSignedIn
      ? await readInstalledRepositories(fetchRest)
      : await readPages((page) => readJson(fetchRest, `/user/repos?per_page=${pageSize}&page=${page}`, repositoryPageSchema))
    return { ok: true, repositories }
  } catch (error) {
    return { ok: false, message: error instanceof Error && !(error instanceof z.ZodError) ? error.message : 'Unexpected GitHub response' }
  }
}

/**
 * Reads one repository, to check the reader can see it and to spell its name as GitHub does.
 * @param fetchRest The GitHub REST caller, holding the reader's token.
 * @param repository The repository as it was typed.
 * @returns The repository, or null when GitHub does not show it to this reader.
 */
export const fetchRepositoryReference = async (
  fetchRest: GithubRestFetcher,
  repository: RepositoryReference,
): Promise<RepositoryReference | null> => {
  const response = await fetchRest(`/repos/${encodeURIComponent(repository.owner)}/${encodeURIComponent(repository.name)}`)
  const parsedRepository = response.ok ? repositoryNodeSchema.safeParse(await response.json()) : null
  return parsedRepository?.success ? referenceOf(parsedRepository.data) : null
}
