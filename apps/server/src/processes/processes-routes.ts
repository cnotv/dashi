import { Hono } from 'hono'
import type { ProcessesReport, RepositoryReference } from '@dashi/contracts'
import { clampedNumber } from '../activity/activity-routes.ts'
import { buildSessionsOverview } from '../activity/aggregate.ts'
import type { AppEnvironment } from '../app/types.ts'
import type { DashboardSession } from '../auth/types.ts'
import { fetchRepositoryProcesses } from './repository-processes.ts'
import type { ProcessesDependencies, RepositoryProcesses } from './types.ts'

const hourMilliseconds = 60 * 60_000
const signInProblem = 'Sign in with GitHub, or save a GitHub token under Credentials, to see CI runs and pull requests.'

/**
 * Builds the route that lists agent sessions and the monitored repositories' CI runs together.
 * GitHub is asked at most once per cache period for each reader, repository and window.
 * @param dependencies The activity store, the repositories and the GitHub callers.
 * @returns The routes, mounted under /api.
 */
export const createProcessesRoutes = (dependencies: ProcessesDependencies) => {
  const { activity, repositories, listStartsSince, githubTokenOf, cacheMilliseconds, now } = dependencies
  const routes = new Hono<AppEnvironment>()
  const processesCache = new Map<string, { processes: RepositoryProcesses; storedAt: number }>()

  const readRepository = async (
    session: DashboardSession | null,
    githubToken: string,
    repository: RepositoryReference,
    hours: number,
    since: string,
  ): Promise<RepositoryProcesses> => {
    const cacheKey = `${session?.user.login ?? '(stored token)'}:${hours}:${repository.owner}/${repository.name}`
    const cachedProcesses = processesCache.get(cacheKey)
    if (cachedProcesses && now() - cachedProcesses.storedAt < cacheMilliseconds) return cachedProcesses.processes
    const processes = await fetchRepositoryProcesses(
      dependencies.createGithubRestFetcher(githubToken),
      dependencies.createGraphqlFetcher(githubToken),
      repository,
      since,
    )
    processesCache.set(cacheKey, { processes, storedAt: now() })
    return processes
  }

  routes.get('/processes', async (context) => {
    const hours = clampedNumber(context.req.query('hours'), 24, 1, 24 * 7)
    const windowStartedAt = new Date(now() - hours * hourMilliseconds).toISOString()
    const session = context.get('session')
    const githubToken = githubTokenOf(session)
    const repositoryProcesses =
      githubToken === null
        ? [{ ciRuns: [], pullRequests: [], problems: [signInProblem] }]
        : await Promise.all(
            repositories.listMonitored().map((repository) => readRepository(session, githubToken, repository, hours, windowStartedAt)),
          )
    const errors = activity.activityStore.readErrorsSince(windowStartedAt)
    const { sessions, generatedAt } = buildSessionsOverview(
      activity.activityStore.readSessions(),
      [],
      activity.activityStore.readTokenSamplesSince(windowStartedAt),
      windowStartedAt,
      now(),
      {
        starts: listStartsSince(windowStartedAt),
        modelPrices: activity.modelPrices,
        codeLines: activity.activityStore.readCodeLinesSince(windowStartedAt),
        errors,
      },
    )
    return context.json<ProcessesReport>({
      sessions,
      ciRuns: repositoryProcesses.flatMap(({ ciRuns }) => ciRuns),
      pullRequests: repositoryProcesses.flatMap(({ pullRequests }) => pullRequests),
      errors,
      problems: repositoryProcesses.flatMap(({ problems }) => problems),
      windowStartedAt,
      generatedAt,
    })
  })

  return routes
}
