import { Hono, type Context } from 'hono'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import { z } from 'zod'
import type { DesignDetails, DesignoAuthorization, DesignoDisconnection, DesignsOverview } from '@dashi/contracts'
import { readJsonBody } from '../app/http.ts'
import type { AppEnvironment } from '../app/types.ts'
import { cookieOptionsFor } from '../auth/auth-routes.ts'
import { createRandomToken } from '../auth/pkce.ts'
import { createDesignReader } from './designs.ts'
import {
  designoAddressFrom,
  designoAuthorizeUrl,
  discoverAuthorizationServer,
  exchangeDesignoCode,
  registerDashi,
  revokeDesignoAccess,
} from './oauth.ts'
import { fileIdSchema, pageIdSchema } from './schema.ts'
import { createDesignoToolCaller } from './tool-caller.ts'
import type { DesignoRouteDependencies, PendingConnection } from './types.ts'

const callbackPath = '/api/designo/callback'
const pendingConnectionMilliseconds = 10 * 60_000
const connectBodySchema = z.object({ address: z.string().min(1).max(2048) })
const pictureQuerySchema = z.object({ page: pageIdSchema.optional(), size: z.enum(['card', 'page']).default('card') })
const pictureWidths = { card: 600, page: 1200 }

const lockedVaultError = { error: 'Unlock the vault under Credentials first: the Designo sign-in is kept there' }
const signedOutError = { error: 'Connect Designo again: it no longer accepts the sign-in Dashi has' }

/**
 * Builds the /api/designo routes: connecting to a Designo server, its designs, and their details and pictures.
 * @param dependencies The connection store, the vault and how to reach Designo.
 * @returns The routes, mounted under /api.
 */
export const createDesignoRoutes = ({ connectionStore, vault, fetchDesigno, publicUrl, secureCookies, now }: DesignoRouteDependencies) => {
  const routes = new Hono<AppEnvironment>()
  const designReader = createDesignReader(createDesignoToolCaller(connectionStore, fetchDesigno, now))
  const pendingConnections = new Map<string, PendingConnection>()
  const redirectUri = `${publicUrl}${callbackPath}`
  const stateCookieName = `${secureCookies ? '__Host-' : ''}dashi_designo`
  const cookieOptions = cookieOptionsFor(secureCookies)

  const endCurrentAccess = async (): Promise<boolean> => {
    const connection = connectionStore.readConnection()
    const refreshToken = connection === null ? undefined : connectionStore.readTokens()?.refreshToken
    return connection === null || refreshToken === undefined || (await revokeDesignoAccess(fetchDesigno, connection, refreshToken))
  }

  const takePendingConnection = (state: string | undefined, stateInBrowser: string | undefined): PendingConnection | null => {
    if (state === undefined || state !== stateInBrowser) return null
    const pending = pendingConnections.get(state)
    pendingConnections.delete(state)
    return pending !== undefined && pending.expiresAt > now() ? pending : null
  }

  routes.get('/designo', async (context) => {
    const connection = connectionStore.readConnection()
    if (connection === null) return context.json<DesignsOverview>({ state: 'disconnected' })
    const { address } = connection
    if (!vault.readState().unlocked) return context.json<DesignsOverview>({ state: 'vault-locked', address })
    const answer = await designReader.listDesigns()
    return context.json<DesignsOverview>(
      answer.state === 'signed-out' ? { state: 'signed-out', address } : { state: 'connected', address, designs: answer.value, readAt: new Date(now()).toISOString() },
    )
  })

  routes.post('/designo/connection', async (context) => {
    if (!vault.readState().unlocked) return context.json(lockedVaultError, 412)
    const { address: typedAddress } = connectBodySchema.parse(await readJsonBody(context.req.raw))
    const address = designoAddressFrom(typedAddress)
    if (address === null) return context.json({ error: 'Write the address as https://your-designo' }, 400)
    const server = await discoverAuthorizationServer(fetchDesigno, address)
    if (server === null) {
      return context.json({ error: `No Designo with sign-in answers at ${address}. Check the address, and that Sign in with Google is on there.` }, 404)
    }
    const pending: PendingConnection = {
      connection: {
        address,
        clientId: await registerDashi(fetchDesigno, server, redirectUri),
        tokenEndpoint: server.token_endpoint,
        revocationEndpoint: server.revocation_endpoint,
      },
      codeVerifier: createRandomToken(),
      expiresAt: now() + pendingConnectionMilliseconds,
    }
    const state = createRandomToken()
    ;[...pendingConnections].filter(([, waiting]) => waiting.expiresAt <= now()).forEach(([expiredState]) => pendingConnections.delete(expiredState))
    pendingConnections.set(state, pending)
    // Bound to this browser, so nobody can send a callback link that connects Dashi to their own Designo.
    setCookie(context, stateCookieName, state, { ...cookieOptions, maxAge: pendingConnectionMilliseconds / 1000 })
    return context.json<DesignoAuthorization>({ authorizeUrl: designoAuthorizeUrl(server, pending, redirectUri, state) })
  })

  routes.get('/designo/callback', async (context) => {
    const { state, code, error, iss } = context.req.query()
    const pending = takePendingConnection(state, getCookie(context, stateCookieName))
    deleteCookie(context, stateCookieName, cookieOptions)
    if (pending === null || iss !== pending.connection.address) return context.redirect('/designs?connect-error=expired')
    if (code === undefined) return context.redirect(`/designs?connect-error=${error === 'access_denied' ? 'denied' : 'failed'}`)
    const isConnected = await exchangeDesignoCode(fetchDesigno, pending, redirectUri, code, now())
      .then(async (outcome) => {
        if (!outcome.ok) return false
        await endCurrentAccess()
        connectionStore.saveConnection(pending.connection, outcome.tokens)
        designReader.forgetCounts()
        return true
      })
      .catch(() => false)
    return context.redirect(isConnected ? '/designs' : '/designs?connect-error=failed')
  })

  routes.delete('/designo/connection', async (context) => {
    if (!vault.readState().unlocked) return context.json(lockedVaultError, 412)
    const isRevoked = await endCurrentAccess()
    connectionStore.forgetConnection()
    designReader.forgetCounts()
    return context.json<DesignoDisconnection>({ isRevoked })
  })

  const refusalFor = (context: Context<AppEnvironment>) => {
    if (connectionStore.readConnection() === null) return context.json({ error: 'Connect Designo first' }, 412)
    return vault.readState().unlocked ? null : context.json(lockedVaultError, 412)
  }

  routes.get('/designo/files/:fileId', async (context) => {
    const fileId = fileIdSchema.safeParse(context.req.param('fileId'))
    if (!fileId.success) return context.json({ error: 'Unknown design' }, 404)
    const refusal = refusalFor(context)
    if (refusal !== null) return refusal
    const answer = await designReader.readDetails(fileId.data)
    return answer.state === 'signed-out' ? context.json(signedOutError, 412) : context.json<DesignDetails>(answer.value)
  })

  routes.get('/designo/files/:fileId/picture', async (context) => {
    const fileId = fileIdSchema.safeParse(context.req.param('fileId'))
    const query = pictureQuerySchema.safeParse(context.req.query())
    if (!fileId.success || !query.success) return context.json({ error: 'Unknown design' }, 404)
    const refusal = refusalFor(context)
    if (refusal !== null) return refusal
    const answer = await designReader.drawPicture({ fileId: fileId.data, pageId: query.data.page, width: pictureWidths[query.data.size] })
    if (answer.state === 'signed-out') return context.json(signedOutError, 412)
    if (answer.value === null) return context.json({ error: 'This page is empty' }, 404)
    return context.body(answer.value, 200, {
      'Content-Type': 'image/png',
      // The address carries the design's save time, so a changed design is a new address.
      'Cache-Control': context.req.query('saved') === undefined ? 'no-store' : 'private, max-age=31536000, immutable',
    })
  })

  return routes
}
