import { DatabaseSync } from 'node:sqlite'
import { describe, expect, it } from 'vitest'
import { createTestApp, getRequest, jsonRequest } from '../app/test-app.ts'
import { fetchAccessibleRepositories } from './accessible-repositories.ts'
import { createRepositoryStore } from './repository-store.ts'

const generativeArt = { owner: 'cnotv', name: 'generative-art' }
const designo = { owner: 'cnotv', name: 'designo' }
const nodeOf = ({ owner, name }: { owner: string; name: string }) => ({ name, owner: { login: owner } })

describe('createRepositoryStore', () => {
  it('takes the seed once, and keeps the choices made since', () => {
    const database = new DatabaseSync(':memory:')
    createRepositoryStore(database, [generativeArt]).setMonitored(generativeArt, false)
    const reopened = createRepositoryStore(database, [generativeArt, designo])
    expect(reopened.listMonitored()).toEqual([])
    expect(reopened.listChoices()).toEqual([{ ...generativeArt, isMonitored: false }])
  })

  it('treats names that differ in case as one repository', () => {
    const store = createRepositoryStore(new DatabaseSync(':memory:'), [generativeArt])
    store.setMonitored({ owner: 'CNOTV', name: 'Generative-Art' }, false)
    expect(store.listChoices()).toHaveLength(1)
  })
})

describe('fetchAccessibleRepositories', () => {
  it('lists the repositories of every installation for a signed-in user, page by page', async () => {
    const fullPage = Array.from({ length: 100 }, (_, index) => nodeOf({ owner: 'cnotv', name: `repo-${index}` }))
    const answers: Record<string, unknown> = {
      '/user/installations?per_page=100': { installations: [{ id: 7 }] },
      '/user/installations/7/repositories?per_page=100&page=1': { repositories: fullPage },
      '/user/installations/7/repositories?per_page=100&page=2': { repositories: [nodeOf(designo)] },
    }
    const result = await fetchAccessibleRepositories(async (path) => Response.json(answers[path]), true)
    expect(result.ok && result.repositories).toHaveLength(101)
    expect(result.ok && result.repositories.at(-1)).toEqual(designo)
  })

  it('says why GitHub refused', async () => {
    expect(await fetchAccessibleRepositories(async () => new Response('{}', { status: 403 }), true)).toEqual({
      ok: false,
      message: 'GitHub answered 403',
    })
  })
})

describe('repository routes', () => {
  const restResponses = () => ({
    '/user/repos?per_page=100&page=1': Response.json([nodeOf(designo), nodeOf(generativeArt)]),
    '/repos/cnotv/Designo': Response.json(nodeOf(designo)),
  })

  it('lists the reachable repositories beside the monitored ones', async () => {
    const { app, vault } = createTestApp({}, {}, { now: 0 }, restResponses())
    vault.addSecretEntry('github-token', '', 'ghp_example')
    expect(await (await app.request(getRequest('/api/repository-settings'))).json()).toEqual({
      repositories: [
        { ...generativeArt, isMonitored: true },
        { ...designo, isMonitored: false },
      ],
      notice: null,
    })
  })

  it('still lists the monitored ones when nobody is signed in', async () => {
    const { app } = createTestApp()
    const settings = await (await app.request(getRequest('/api/repository-settings'))).json()
    expect(settings).toEqual({
      repositories: [{ ...generativeArt, isMonitored: true }],
      notice: expect.stringContaining('Sign in with GitHub'),
    })
  })

  it('monitors a repository under the name GitHub gives it, and stops, at once', async () => {
    const { app, vault } = createTestApp({}, {}, { now: 0 }, restResponses())
    vault.addSecretEntry('github-token', '', 'ghp_example')
    const setMonitored = (key: string, isMonitored: boolean) =>
      app.request(jsonRequest('PUT', `/api/repositories/${key}/monitoring`, { isMonitored }))
    const readMonitored = async () => (await app.request(getRequest('/api/repositories'))).json()

    expect((await setMonitored('cnotv/Designo', true)).status).toBe(204)
    expect(await readMonitored()).toEqual([generativeArt, designo])
    expect((await setMonitored('cnotv/generative-art', false)).status).toBe(204)
    expect(await readMonitored()).toEqual([designo])
    expect((await app.request(getRequest('/api/repositories/cnotv/generative-art/board'))).status).toBe(404)
  })

  it('refuses a repository GitHub does not show, one never listed, and a malformed name', async () => {
    const { app, vault } = createTestApp()
    vault.addSecretEntry('github-token', '', 'ghp_example')
    const statusOf = async (key: string, isMonitored: boolean) =>
      (await app.request(jsonRequest('PUT', `/api/repositories/${key}/monitoring`, { isMonitored }))).status
    expect(await statusOf('cnotv/unseen', true)).toBe(404)
    expect(await statusOf('cnotv/unseen', false)).toBe(404)
    expect(await statusOf('cnotv/a%20b', true)).toBe(400)
  })

  it('needs a session in cloud mode', async () => {
    const { app } = createTestApp({}, { signInRequired: true })
    expect((await app.request(getRequest('/api/repository-settings'))).status).toBe(401)
    expect((await app.request(jsonRequest('PUT', '/api/repositories/cnotv/designo/monitoring', { isMonitored: true }))).status).toBe(401)
  })
})
