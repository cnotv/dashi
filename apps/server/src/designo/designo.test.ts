import { describe, expect, it } from 'vitest'
import { createTestApp, getRequest, jsonRequest } from '../app/test-app.ts'
import { designoAddressFrom } from './oauth.ts'
import { pictureScaleFor } from './designs.ts'
import type { DesignoFetcher } from './types.ts'

const address = 'https://designo.example.com'
const hour = 60 * 60_000
const picture = Buffer.from('a picture')

const pageTree = { children: [{ node: { x: 0, y: 0, width: 1200, height: 800, visible: true } }] }

const toolAnswers: Record<string, unknown> = {
  list_files: [
    { id: 'file-old', name: 'Old poster', nodeCount: 3, updatedAt: 1000 },
    { id: 'file-new', name: 'Lobby', nodeCount: 9, updatedAt: 2000 },
  ],
  list_pages: [{ pageId: 'page-1', name: 'Start', nodeCount: 9 }],
  get_document_tree: pageTree,
}

const commentsOf = (fileId: string) => ({
  comments: fileId === 'file-new' ? [{ id: 'comment-1', nodeId: null, x: 0, y: 0, text: 'Too tight', author: 'Ada', createdAt: '2026-12-01T10:00:00.000Z', resolved: false }] : [],
})

// A Designo that issues numbered tokens, accepts only the newest pair and records what it is asked.
const createFakeDesigno = () => {
  const memory = { issued: 0, isBlocked: false, isRevoked: false, toolCalls: [] as { name: string; arguments: Record<string, unknown> }[], refreshes: 0, issuer: address }
  const issueTokens = () => {
    memory.issued += 1
    return Response.json({ access_token: `access-${memory.issued}`, refresh_token: `refresh-${memory.issued}`, expires_in: 3600, token_type: 'Bearer' })
  }
  const answerTool = (body: { params: { name: string; arguments: Record<string, unknown> } }) => {
    memory.toolCalls.push(body.params)
    const { name, arguments: toolArguments } = body.params
    if (name === 'get_screenshot') return [{ type: 'image', mimeType: 'image/png', data: picture.toString('base64') }]
    return [{ type: 'text', text: JSON.stringify(name === 'get_comments' ? commentsOf(String(toolArguments.fileId)) : toolAnswers[name]) }]
  }
  const fetchDesigno: DesignoFetcher = async (url, request) => {
    const path = new URL(url).pathname
    if (path === '/.well-known/oauth-authorization-server') {
      return Response.json({
        issuer: memory.issuer,
        authorization_endpoint: `${address}/authorize`,
        token_endpoint: `${address}/token`,
        registration_endpoint: `${address}/register`,
        revocation_endpoint: `${address}/revoke`,
      })
    }
    if (path === '/register') return Response.json({ client_id: 'client-1' }, { status: 201 })
    const body = String(request?.body)
    if (path === '/token') {
      const form = new URLSearchParams(body)
      if (form.get('grant_type') === 'authorization_code') return form.get('code') === 'good-code' ? issueTokens() : Response.json({}, { status: 400 })
      memory.refreshes += 1
      return memory.isBlocked || form.get('refresh_token') !== `refresh-${memory.issued}` ? Response.json({}, { status: 400 }) : issueTokens()
    }
    if (path === '/revoke') {
      memory.isRevoked = new URLSearchParams(body).get('token') === `refresh-${memory.issued}`
      return Response.json({})
    }
    const isAccepted = !memory.isBlocked && new Headers(request?.headers).get('authorization') === `Bearer access-${memory.issued}`
    return isAccepted ? Response.json({ jsonrpc: '2.0', id: 1, result: { content: answerTool(JSON.parse(body)) } }) : Response.json({}, { status: 401 })
  }
  return { memory, fetchDesigno }
}

const createDesignoTestApp = () => {
  const designo = createFakeDesigno()
  const clock = { now: 0 }
  const testApp = createTestApp({ fetchDesigno: designo.fetchDesigno }, {}, clock)
  const startConnecting = async () => {
    const response = await testApp.app.request(jsonRequest('POST', '/api/designo/connection', { address: `${address}/files/file-new` }))
    const { authorizeUrl } = (await response.json()) as { authorizeUrl: string }
    return { authorizeUrl: new URL(authorizeUrl), cookie: (response.headers.get('set-cookie') ?? '').split(';')[0] ?? '' }
  }
  const comeBack = (state: string, cookie: string, parameters = `code=good-code&iss=${encodeURIComponent(address)}`) =>
    testApp.app.request(getRequest(`/api/designo/callback?state=${state}&${parameters}`, { cookie }))
  const connect = async () => {
    const { authorizeUrl, cookie } = await startConnecting()
    return comeBack(authorizeUrl.searchParams.get('state') ?? '', cookie)
  }
  const readOverview = async () => (await testApp.app.request(getRequest('/api/designo'))).json()
  return { ...testApp, designo, clock, startConnecting, comeBack, connect, readOverview }
}

describe('connecting Designo', () => {
  it('sends the browser to the consent page and lists the designs once it comes back', async () => {
    const { startConnecting, comeBack, readOverview } = createDesignoTestApp()
    expect(await readOverview()).toEqual({ state: 'disconnected' })
    const { authorizeUrl, cookie } = await startConnecting()
    expect(authorizeUrl.origin + authorizeUrl.pathname).toBe(`${address}/authorize`)
    expect(Object.fromEntries(authorizeUrl.searchParams)).toMatchObject({
      client_id: 'client-1',
      code_challenge_method: 'S256',
      redirect_uri: 'http://localhost:4317/api/designo/callback',
      resource: `${address}/mcp`,
    })
    const response = await comeBack(authorizeUrl.searchParams.get('state') ?? '', cookie)
    expect(response.headers.get('location')).toBe('/designs')
    expect(await readOverview()).toEqual({
      state: 'connected',
      address,
      designs: [
        { fileId: 'file-new', name: 'Lobby', updatedAt: new Date(2000).toISOString(), openCommentCount: 1 },
        { fileId: 'file-old', name: 'Old poster', updatedAt: new Date(1000).toISOString(), openCommentCount: 0 },
      ],
      readAt: new Date(0).toISOString(),
    })
  })

  it('refuses a callback from another browser, a wrong issuer, a late one and a denied one', async () => {
    const { startConnecting, comeBack, clock, readOverview } = createDesignoTestApp()
    const locationAfter = async (change: { cookie?: string; parameters?: string; wait?: number }) => {
      const { authorizeUrl, cookie } = await startConnecting()
      clock.now += change.wait ?? 0
      const response = await comeBack(authorizeUrl.searchParams.get('state') ?? '', change.cookie ?? cookie, change.parameters)
      return response.headers.get('location')
    }
    expect(await locationAfter({ cookie: 'dashi_designo=other' })).toBe('/designs?connect-error=expired')
    expect(await locationAfter({ parameters: 'code=good-code&iss=https://evil.example.com' })).toBe('/designs?connect-error=expired')
    expect(await locationAfter({ wait: hour })).toBe('/designs?connect-error=expired')
    expect(await locationAfter({ parameters: `error=access_denied&iss=${address}` })).toBe('/designs?connect-error=denied')
    expect(await locationAfter({ parameters: `code=bad-code&iss=${address}` })).toBe('/designs?connect-error=failed')
    expect(await readOverview()).toEqual({ state: 'disconnected' })
  })

  it('refuses a server whose sign-in points at another origin', async () => {
    const { app, designo } = createDesignoTestApp()
    designo.memory.issuer = 'https://evil.example.com'
    const response = await app.request(jsonRequest('POST', '/api/designo/connection', { address }))
    expect(response.status).toBe(404)
  })

  it('keeps the tokens encrypted and never answers with one', async () => {
    const { app, connect, database } = createDesignoTestApp()
    await connect()
    const stored = JSON.stringify([database.prepare('SELECT * FROM secrets').all(), database.prepare('SELECT * FROM designo_connection').all()])
    const answered = await Promise.all(['/api/designo', '/api/secrets', '/api/designo/files/file-new'].map(async (path) => (await app.request(getRequest(path))).text()))
    expect([stored, ...answered].join()).not.toMatch(/access-1|refresh-1/)
  })

  it('needs a signed-in session in cloud mode', async () => {
    const { app } = createTestApp({}, { signInRequired: true })
    const statuses = await Promise.all(
      ['/api/designo', '/api/designo/callback', '/api/designo/files/file-new', '/api/designo/files/file-new/picture'].map(async (path) => (await app.request(getRequest(path))).status),
    )
    expect(statuses).toEqual([401, 401, 401, 401])
    expect((await app.request(jsonRequest('POST', '/api/designo/connection', { address }))).status).toBe(401)
    expect((await app.request(jsonRequest('DELETE', '/api/designo/connection', {}))).status).toBe(401)
  })
})

describe('staying connected', () => {
  it('renews an expired token once for requests that arrive together', async () => {
    const { connect, clock, designo, readOverview } = createDesignoTestApp()
    await connect()
    clock.now = hour
    const overviews = await Promise.all([readOverview(), readOverview()])
    expect(overviews).toMatchObject([{ state: 'connected' }, { state: 'connected' }])
    expect(designo.memory.refreshes).toBe(1)
  })

  it('asks to connect again when Designo refuses, and works again once it accepts', async () => {
    const { connect, designo, readOverview } = createDesignoTestApp()
    await connect()
    designo.memory.isBlocked = true
    expect(await readOverview()).toEqual({ state: 'signed-out', address })
    designo.memory.isBlocked = false
    expect(await readOverview()).toMatchObject({ state: 'connected' })
  })

  it('revokes the access and forgets the tokens on disconnect', async () => {
    const { app, connect, designo, database, readOverview } = createDesignoTestApp()
    await connect()
    const response = await app.request(jsonRequest('DELETE', '/api/designo/connection', {}))
    expect(await response.json()).toEqual({ isRevoked: true })
    expect(designo.memory.isRevoked).toBe(true)
    expect(database.prepare('SELECT * FROM secrets').all()).toEqual([])
    expect(await readOverview()).toEqual({ state: 'disconnected' })
  })
})

describe('reading designs', () => {
  it('counts the comments of a design again only when it was saved', async () => {
    const { connect, designo, readOverview } = createDesignoTestApp()
    await connect()
    await readOverview()
    await readOverview()
    expect(designo.memory.toolCalls.filter((call) => call.name === 'get_comments')).toHaveLength(2)
  })

  it('answers the pages and open comments of a design', async () => {
    const { app, connect } = createDesignoTestApp()
    await connect()
    expect(await (await app.request(getRequest('/api/designo/files/file-new'))).json()).toEqual({
      pages: [{ pageId: 'page-1', name: 'Start' }],
      comments: [{ commentId: 'comment-1', text: 'Too tight', author: 'Ada', createdAt: '2026-12-01T10:00:00.000Z' }],
    })
  })

  it('serves a page as a picture drawn to size, kept by the browser until the next save', async () => {
    const { app, connect, designo } = createDesignoTestApp()
    await connect()
    const response = await app.request(getRequest('/api/designo/files/file-new/picture?page=page-1&saved=2000'))
    expect(response.headers.get('content-type')).toBe('image/png')
    expect(response.headers.get('cache-control')).toContain('immutable')
    expect(Buffer.from(await response.arrayBuffer())).toEqual(picture)
    expect(designo.memory.toolCalls.at(-1)).toEqual({ name: 'get_screenshot', arguments: { fileId: 'file-new', nodeId: 'page-1', scale: 0.5 } })
  })

  it('refuses ids that are not ids', async () => {
    const { app, connect } = createDesignoTestApp()
    await connect()
    expect((await app.request(getRequest('/api/designo/files/a%20b'))).status).toBe(404)
    expect((await app.request(getRequest('/api/designo/files/file-new/picture?page=..%2F'))).status).toBe(404)
  })
})

describe('designoAddressFrom', () => {
  it('reads the origin from what was pasted, and refuses plain http elsewhere', () => {
    expect(designoAddressFrom(' designo.example.com ')).toBe(address)
    expect(designoAddressFrom(`${address}/mcp`)).toBe(address)
    expect(designoAddressFrom('http://localhost:3020/files')).toBe('http://localhost:3020')
    expect(designoAddressFrom('http://designo.example.com')).toBeNull()
    expect(designoAddressFrom('https://user:password@designo.example.com')).toBeNull()
  })
})

describe('pictureScaleFor', () => {
  const treeOf = (width: number, height: number, visible = true) => ({ children: [{ node: { x: 0, y: 0, width, height, visible } }] })
  it('fits the width, holds back a very tall page and skips an empty one', () => {
    expect(pictureScaleFor(treeOf(1200, 800), 600)).toBe(0.5)
    expect(pictureScaleFor(treeOf(1000, 64_000), 1000)).toBe(0.5)
    expect(pictureScaleFor(treeOf(1200, 800, false), 600)).toBeNull()
  })
})
