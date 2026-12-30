import type { z } from 'zod'
import type { DesignDetails, DesignSummary } from '@dashi/contracts'
import type { Vault } from '../secrets/types.ts'
import type { authorizationServerSchema, toolContentSchema } from './schema.ts'

export type DesignoFetcher = (url: string, request?: RequestInit) => Promise<Response>

export type AuthorizationServer = z.infer<typeof authorizationServerSchema>
export type ToolContent = z.infer<typeof toolContentSchema>

export interface DesignoTokens {
  accessToken: string
  refreshToken: string
  accessExpiresAt: number
}

export interface DesignoConnection {
  address: string
  clientId: string
  tokenEndpoint: string
  revocationEndpoint: string
  accessExpiresAt: number
}

export interface DesignoConnectionStore {
  readConnection: () => DesignoConnection | null
  readTokens: () => Pick<DesignoTokens, 'accessToken' | 'refreshToken'> | null
  saveConnection: (connection: Omit<DesignoConnection, 'accessExpiresAt'>, tokens: DesignoTokens) => void
  replaceTokens: (clientId: string, tokens: DesignoTokens) => void
  forgetConnection: () => void
}

// What the browser took to Designo's consent page, kept until it comes back.
export interface PendingConnection {
  connection: Omit<DesignoConnection, 'accessExpiresAt'>
  codeVerifier: string
  expiresAt: number
}

export type TokenOutcome = { ok: true; tokens: DesignoTokens } | { ok: false }

// Signed out means Designo no longer accepts Dashi's tokens, so a person has to connect again.
export type DesignoAnswer<Value> = { state: 'signed-out' } | { state: 'answered'; value: Value }

export type DesignoToolCaller = (toolName: string, toolArguments: Record<string, unknown>) => Promise<DesignoAnswer<ToolContent[]>>

export interface PictureRequest {
  fileId: string
  pageId: string | undefined
  width: number
}

export interface DesignReader {
  listDesigns: () => Promise<DesignoAnswer<DesignSummary[]>>
  readDetails: (fileId: string) => Promise<DesignoAnswer<DesignDetails>>
  // Null for a page with nothing on it.
  drawPicture: (request: PictureRequest) => Promise<DesignoAnswer<Uint8Array<ArrayBuffer> | null>>
  forgetCounts: () => void
}

export interface DesignoRouteDependencies {
  connectionStore: DesignoConnectionStore
  vault: Vault
  fetchDesigno: DesignoFetcher
  publicUrl: string
  secureCookies: boolean
  now: () => number
}
