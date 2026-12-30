import { Hono } from 'hono'
import { z } from 'zod'
import type { RepositoryChoice, RepositoryReference, RepositorySettings } from '@dashi/contracts'
import { readJsonBody } from '../app/http.ts'
import type { AppEnvironment } from '../app/types.ts'
import { fetchAccessibleRepositories, fetchRepositoryReference } from './accessible-repositories.ts'
import { repositoryReferenceSchema } from './load-repositories.ts'
import type { RepositoryRouteDependencies } from './types.ts'

const monitoringBodySchema = z.object({ isMonitored: z.boolean() })
const signInNotice = 'Sign in with GitHub, or save a GitHub token under Credentials, to list your other repositories.'

const keyOf = (repository: RepositoryReference): string => `${repository.owner}/${repository.name}`.toLowerCase()

const withAccessible = (choices: RepositoryChoice[], accessible: RepositoryReference[]): RepositoryChoice[] => {
  const knownKeys = new Set(choices.map(keyOf))
  const newChoices = accessible.filter((repository) => !knownKeys.has(keyOf(repository))).map((repository) => ({ ...repository, isMonitored: false }))
  return [...choices, ...newChoices].sort(
    (first, second) => Number(second.isMonitored) - Number(first.isMonitored) || keyOf(first).localeCompare(keyOf(second)),
  )
}

/**
 * Builds the routes that list the monitored repositories and turn monitoring on or off.
 * @param dependencies The repository store, the reader's token and the GitHub caller.
 * @returns The routes, mounted under /api.
 */
export const createRepositoryRoutes = ({ repositories, githubTokenOf, createGithubRestFetcher }: RepositoryRouteDependencies) => {
  const routes = new Hono<AppEnvironment>()

  routes.get('/repositories', (context) => context.json(repositories.listMonitored()))

  routes.get('/repository-settings', async (context) => {
    const session = context.get('session')
    const githubToken = githubTokenOf(session)
    const choices = repositories.listChoices()
    if (githubToken === null) return context.json<RepositorySettings>({ repositories: withAccessible(choices, []), notice: signInNotice })
    const accessible = await fetchAccessibleRepositories(createGithubRestFetcher(githubToken), session !== null)
    return context.json<RepositorySettings>({
      repositories: withAccessible(choices, accessible.ok ? accessible.repositories : []),
      notice: accessible.ok ? null : `Your other repositories could not be listed: ${accessible.message}.`,
    })
  })

  routes.put('/repositories/:owner/:name/monitoring', async (context) => {
    const parsedRepository = repositoryReferenceSchema.safeParse(context.req.param())
    if (!parsedRepository.success) return context.json({ error: 'Write the repository as owner/name' }, 400)
    const { isMonitored } = monitoringBodySchema.parse(await readJsonBody(context.req.raw))
    if (!isMonitored) {
      const isKnown = repositories.listChoices().some((choice) => keyOf(choice) === keyOf(parsedRepository.data))
      if (!isKnown) return context.json({ error: 'Unknown repository' }, 404)
      repositories.setMonitored(parsedRepository.data, false)
      return context.body(null, 204)
    }
    const githubToken = githubTokenOf(context.get('session'))
    if (githubToken === null) return context.json({ error: 'Sign in with GitHub, or save a GitHub token under Credentials' }, 412)
    const repository = await fetchRepositoryReference(createGithubRestFetcher(githubToken), parsedRepository.data)
    if (repository === null) {
      return context.json({ error: `GitHub does not show ${keyOf(parsedRepository.data)} to Dashi. Check its name, and that the GitHub App is installed on it.` }, 404)
    }
    repositories.setMonitored(repository, true)
    return context.body(null, 204)
  })

  return routes
}
