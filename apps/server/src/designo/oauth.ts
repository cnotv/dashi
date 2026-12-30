import { codeChallengeFor } from '../auth/pkce.ts'
import { authorizationServerSchema, registeredClientSchema, tokenResponseSchema } from './schema.ts'
import type { AuthorizationServer, DesignoConnection, DesignoFetcher, PendingConnection, TokenOutcome } from './types.ts'

const loopbackHostNames = ['localhost', '127.0.0.1', '[::1]']

/**
 * Reads the server's origin out of what a person typed or pasted, such as a link to a design.
 * @param typedAddress The address, with or without its scheme.
 * @returns The origin, or null when it is not https, or http on this machine.
 */
export const designoAddressFrom = (typedAddress: string): string | null => {
  const trimmedAddress = typedAddress.trim()
  const addressWithScheme = trimmedAddress.includes('://') ? trimmedAddress : `https://${trimmedAddress}`
  if (!URL.canParse(addressWithScheme)) return null
  const url = new URL(addressWithScheme)
  const isAllowed = url.protocol === 'https:' || (url.protocol === 'http:' && loopbackHostNames.includes(url.hostname))
  return isAllowed && url.username === '' && url.password === '' ? url.origin : null
}

/**
 * The address Dashi's tokens are for: Designo's remote endpoint.
 * @param address The Designo server's origin.
 * @returns The endpoint's URL.
 */
export const designoEndpointOf = (address: string): string => `${address}/mcp`

const postForm = (fetchDesigno: DesignoFetcher, url: string, fields: Record<string, string>): Promise<Response> =>
  fetchDesigno(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(fields).toString(),
  })

/**
 * Finds how to sign in to a Designo server.
 * @param fetchDesigno Sends the request.
 * @param address The server's origin.
 * @returns Its sign-in endpoints, or null when no Designo with sign-in answers there.
 */
export const discoverAuthorizationServer = async (fetchDesigno: DesignoFetcher, address: string): Promise<AuthorizationServer | null> => {
  const answer: unknown = await fetchDesigno(`${address}/.well-known/oauth-authorization-server`)
    .then((response) => (response.ok ? response.json() : null))
    .catch(() => null)
  const parsedServer = authorizationServerSchema.safeParse(answer)
  if (!parsedServer.success) return null
  // Tokens are sent to these addresses, so none may point away from the server the person named.
  const isOnItsOwnOrigin = Object.values(parsedServer.data).every((url) => new URL(url).origin === address)
  return isOnItsOwnOrigin ? parsedServer.data : null
}

/**
 * Announces Dashi to a Designo server.
 * @param fetchDesigno Sends the request.
 * @param server The server's sign-in endpoints.
 * @param redirectUri Where the server sends the browser back to.
 * @returns The client id Designo gave Dashi.
 */
export const registerDashi = async (fetchDesigno: DesignoFetcher, server: AuthorizationServer, redirectUri: string): Promise<string> => {
  const response = await fetchDesigno(server.registration_endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      client_name: 'Dashi',
      redirect_uris: [redirectUri],
      token_endpoint_auth_method: 'none',
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
    }),
  })
  if (!response.ok) throw new Error(`Designo refused to register Dashi (${response.status})`)
  return registeredClientSchema.parse(await response.json()).client_id
}

/**
 * Builds the address of Designo's consent page.
 * @param server The server's sign-in endpoints.
 * @param pending The connection being made.
 * @param redirectUri Where the server sends the browser back to.
 * @param state Ties the answer to the browser that asked.
 * @returns The address to send the browser to.
 */
export const designoAuthorizeUrl = (server: AuthorizationServer, pending: PendingConnection, redirectUri: string, state: string): string => {
  const parameters = new URLSearchParams({
    response_type: 'code',
    client_id: pending.connection.clientId,
    redirect_uri: redirectUri,
    code_challenge: codeChallengeFor(pending.codeVerifier),
    code_challenge_method: 'S256',
    state,
    resource: designoEndpointOf(pending.connection.address),
  })
  return `${server.authorization_endpoint}?${parameters.toString()}`
}

const requestTokens = async (
  fetchDesigno: DesignoFetcher,
  connection: Pick<DesignoConnection, 'address' | 'clientId' | 'tokenEndpoint'>,
  grant: Record<string, string>,
  now: number,
): Promise<TokenOutcome> => {
  const response = await postForm(fetchDesigno, connection.tokenEndpoint, {
    ...grant,
    client_id: connection.clientId,
    resource: designoEndpointOf(connection.address),
  })
  // 400 is Designo's answer for a code or token it will never take; anything else may pass.
  if (response.status === 400) return { ok: false }
  if (!response.ok) throw new Error(`Designo could not renew its sign-in (${response.status})`)
  const answer = tokenResponseSchema.parse(await response.json())
  return {
    ok: true,
    tokens: { accessToken: answer.access_token, refreshToken: answer.refresh_token, accessExpiresAt: now + answer.expires_in * 1000 },
  }
}

/**
 * Trades the code Designo sent back for tokens.
 * @param fetchDesigno Sends the request.
 * @param pending The connection being made.
 * @param redirectUri The address the code was sent to.
 * @param code The code.
 * @param now The time the tokens' lifetime counts from.
 * @returns The tokens, or a refusal.
 */
export const exchangeDesignoCode = (fetchDesigno: DesignoFetcher, pending: PendingConnection, redirectUri: string, code: string, now: number): Promise<TokenOutcome> =>
  requestTokens(
    fetchDesigno,
    pending.connection,
    { grant_type: 'authorization_code', code, code_verifier: pending.codeVerifier, redirect_uri: redirectUri },
    now,
  )

/**
 * Trades the refresh token for a new pair.
 * @param fetchDesigno Sends the request.
 * @param connection The connection the token belongs to.
 * @param refreshToken The token, which works once.
 * @param now The time the tokens' lifetime counts from.
 * @returns The tokens, or a refusal.
 */
export const refreshDesignoTokens = (fetchDesigno: DesignoFetcher, connection: DesignoConnection, refreshToken: string, now: number): Promise<TokenOutcome> =>
  requestTokens(fetchDesigno, connection, { grant_type: 'refresh_token', refresh_token: refreshToken }, now)

/**
 * Ends Dashi's access in Designo.
 * @param fetchDesigno Sends the request.
 * @param connection The connection to end.
 * @param refreshToken Its refresh token.
 * @returns Whether Designo confirmed it.
 */
export const revokeDesignoAccess = (fetchDesigno: DesignoFetcher, connection: DesignoConnection, refreshToken: string): Promise<boolean> =>
  postForm(fetchDesigno, connection.revocationEndpoint, { token: refreshToken, client_id: connection.clientId })
    .then((response) => response.ok)
    .catch(() => false)
