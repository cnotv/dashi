import { designoEndpointOf, refreshDesignoTokens } from './oauth.ts'
import { toolResponseSchema } from './schema.ts'
import type { DesignoConnection, DesignoConnectionStore, DesignoFetcher, DesignoToolCaller } from './types.ts'

const designoTimeoutMilliseconds = 30_000
const renewBeforeExpiryMilliseconds = 60_000

/**
 * Sends one request to the connected Designo server.
 * @param url The address.
 * @param request The request.
 * @returns The raw response.
 */
export const fetchDesigno: DesignoFetcher = (url, request = {}) =>
  // A redirect could carry a token to another server, and no Designo endpoint answers with one.
  fetch(url, { ...request, redirect: 'error', signal: AbortSignal.timeout(designoTimeoutMilliseconds) })

/**
 * Creates the caller for the connected server's tools, which renews Dashi's tokens as they run out.
 * @param connectionStore Where the connection and its tokens are kept.
 * @param sendRequest Sends each request.
 * @param now The current time.
 * @returns The caller; it throws when Designo cannot be reached or a tool fails.
 */
export const createDesignoToolCaller = (connectionStore: DesignoConnectionStore, sendRequest: DesignoFetcher, now: () => number): DesignoToolCaller => {
  // A refresh token works once, so requests that find the access token expired share one renewal.
  const renewal: { current: Promise<string | null> | null } = { current: null }

  const renewAccessToken = (connection: DesignoConnection): Promise<string | null> => {
    const renew = async (): Promise<string | null> => {
      const refreshToken = connectionStore.readTokens()?.refreshToken
      if (refreshToken === undefined) return null
      const outcome = await refreshDesignoTokens(sendRequest, connection, refreshToken, now())
      if (!outcome.ok) return null
      connectionStore.replaceTokens(connection.clientId, outcome.tokens)
      return outcome.tokens.accessToken
    }
    renewal.current ??= renew().finally(() => {
      renewal.current = null
    })
    return renewal.current
  }

  const currentAccessToken = async (connection: DesignoConnection): Promise<string | null> =>
    connection.accessExpiresAt - now() > renewBeforeExpiryMilliseconds
      ? (connectionStore.readTokens()?.accessToken ?? null)
      : renewAccessToken(connection)

  // Another request may have renewed the token while this one was on its way.
  const tokenAfterRefusal = async (connection: DesignoConnection, refusedToken: string): Promise<string | null> => {
    const storedToken = connectionStore.readTokens()?.accessToken ?? null
    return storedToken !== null && storedToken !== refusedToken ? storedToken : renewAccessToken(connection)
  }

  return async (toolName, toolArguments) => {
    const connection = connectionStore.readConnection()
    if (connection === null) return { state: 'signed-out' }
    const post = (accessToken: string): Promise<Response> =>
      sendRequest(designoEndpointOf(connection.address), {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
        },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: toolName, arguments: toolArguments } }),
      })

    const accessToken = await currentAccessToken(connection)
    if (accessToken === null) return { state: 'signed-out' }
    const firstResponse = await post(accessToken)
    const renewedToken = firstResponse.status === 401 ? await tokenAfterRefusal(connection, accessToken) : accessToken
    if (renewedToken === null) return { state: 'signed-out' }
    const response = firstResponse.status === 401 ? await post(renewedToken) : firstResponse
    if (response.status === 401) return { state: 'signed-out' }
    if (!response.ok) throw new Error(`Designo answered ${response.status}`)
    const parsedAnswer = toolResponseSchema.safeParse(await response.json())
    if (!parsedAnswer.success) throw new Error('Designo sent an answer Dashi cannot read')
    const { isError, content } = parsedAnswer.data.result
    if (isError === true) throw new Error(`Designo: ${content[0]?.text ?? 'the request failed'}`)
    return { state: 'answered', value: content }
  }
}
