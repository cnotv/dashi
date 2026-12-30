import type { DatabaseSync } from 'node:sqlite'
import type { RepositoryChoice, RepositoryReference } from '@dashi/contracts'
import type { RepositoryStore } from './types.ts'

/**
 * Creates the store of monitored repositories. The seed fills it once, when it has never held a
 * repository; from then on the choices made in Dashi are the only ones that count.
 * @param database The database; its table is created when missing.
 * @param seedRepositories The repositories of config/repos.json.
 * @returns The repository store.
 */
export const createRepositoryStore = (database: DatabaseSync, seedRepositories: RepositoryReference[]): RepositoryStore => {
  // GitHub names ignore case, so one repository never gets two rows.
  database.exec(`
    CREATE TABLE IF NOT EXISTS monitored_repositories (
      owner TEXT NOT NULL COLLATE NOCASE,
      name TEXT NOT NULL COLLATE NOCASE,
      is_monitored INTEGER NOT NULL,
      PRIMARY KEY (owner, name)
    );
  `)
  const upsertRepository = database.prepare(`
    INSERT INTO monitored_repositories (owner, name, is_monitored) VALUES (?, ?, ?)
    ON CONFLICT(owner, name) DO UPDATE SET is_monitored = excluded.is_monitored
  `)
  const setMonitored = (repository: RepositoryReference, isMonitored: boolean): void => {
    upsertRepository.run(repository.owner, repository.name, isMonitored ? 1 : 0)
  }
  const listChoices = (): RepositoryChoice[] =>
    database
      .prepare('SELECT owner, name, is_monitored FROM monitored_repositories ORDER BY rowid')
      .all()
      .map((row) => ({ owner: String(row.owner), name: String(row.name), isMonitored: row.is_monitored === 1 }))

  if (listChoices().length === 0) seedRepositories.forEach((repository) => setMonitored(repository, true))

  return {
    listMonitored: () =>
      listChoices()
        .filter((choice) => choice.isMonitored)
        .map(({ owner, name }) => ({ owner, name })),
    listChoices,
    setMonitored,
  }
}
