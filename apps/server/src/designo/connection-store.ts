import type { DatabaseSync } from 'node:sqlite'
import type { Vault } from '../secrets/types.ts'
import type { DesignoConnection, DesignoConnectionStore, DesignoTokens } from './types.ts'

const accessTokenName = 'designo-access-token'
const refreshTokenName = 'designo-refresh-token'

/**
 * Keeps the one Designo server Dashi is connected to: its address in the database, its tokens in the vault.
 * @param database The dashboard's database.
 * @param vault The vault the tokens are encrypted in.
 * @returns The store.
 */
export const createDesignoConnectionStore = (database: DatabaseSync, vault: Vault): DesignoConnectionStore => {
  database.exec(`
    CREATE TABLE IF NOT EXISTS designo_connection (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      address TEXT NOT NULL,
      client_id TEXT NOT NULL,
      token_endpoint TEXT NOT NULL,
      revocation_endpoint TEXT NOT NULL,
      access_expires_at INTEGER NOT NULL
    )
  `)

  const readConnection = (): DesignoConnection | null => {
    const row = database.prepare('SELECT * FROM designo_connection WHERE id = 1').get()
    return row === undefined
      ? null
      : {
          address: String(row.address),
          clientId: String(row.client_id),
          tokenEndpoint: String(row.token_endpoint),
          revocationEndpoint: String(row.revocation_endpoint),
          accessExpiresAt: Number(row.access_expires_at),
        }
  }

  const saveTokens = (tokens: DesignoTokens): void => {
    vault.saveSecret(accessTokenName, tokens.accessToken)
    vault.saveSecret(refreshTokenName, tokens.refreshToken)
  }

  return {
    readConnection,
    readTokens: () => {
      const accessToken = vault.readSecretValue(accessTokenName)
      const refreshToken = vault.readSecretValue(refreshTokenName)
      return accessToken === null || refreshToken === null ? null : { accessToken, refreshToken }
    },
    saveConnection: (connection, tokens) => {
      saveTokens(tokens)
      database
        .prepare(
          `INSERT OR REPLACE INTO designo_connection (id, address, client_id, token_endpoint, revocation_endpoint, access_expires_at)
           VALUES (1, ?, ?, ?, ?, ?)`,
        )
        .run(connection.address, connection.clientId, connection.tokenEndpoint, connection.revocationEndpoint, tokens.accessExpiresAt)
    },
    replaceTokens: (clientId, tokens) => {
      // A refresh that finishes after a disconnect, or after connecting elsewhere, must not bring its tokens back.
      if (readConnection()?.clientId !== clientId) return
      saveTokens(tokens)
      database.prepare('UPDATE designo_connection SET access_expires_at = ? WHERE id = 1').run(tokens.accessExpiresAt)
    },
    forgetConnection: () => {
      vault.deleteSecret(accessTokenName)
      vault.deleteSecret(refreshTokenName)
      database.exec('DELETE FROM designo_connection')
    },
  }
}
