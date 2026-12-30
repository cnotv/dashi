import type { DatabaseSync } from 'node:sqlite'
import type { AgentError, AgentSessionState, ClaudeProject } from '@dashi/contracts'
import { agentProviderOf } from './ingest.ts'
import { sessionBillingOf } from './origin.ts'
import type { ActivityStore, AgentEvent, CodeLinesPoint, StoredCodeLines, StoredEvent, StoredSession, StoredTokenSample, TokenType, TokenUsagePoint } from './types.ts'

const createSchema = (database: DatabaseSync): void => {
  database.exec(`
    CREATE TABLE IF NOT EXISTS agent_sessions (
      session_id TEXT PRIMARY KEY,
      provider TEXT NOT NULL,
      repository_owner TEXT,
      repository_name TEXT,
      branch TEXT,
      state TEXT NOT NULL,
      started_at TEXT NOT NULL,
      last_event_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS agent_session_events (
      session_id TEXT NOT NULL,
      state TEXT NOT NULL,
      occurred_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS agent_session_events_by_time ON agent_session_events (occurred_at);
    CREATE TABLE IF NOT EXISTS token_usage_series (
      series_key TEXT PRIMARY KEY,
      tokens INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS token_usage_samples (
      session_id TEXT NOT NULL,
      model TEXT NOT NULL,
      token_type TEXT NOT NULL,
      tokens INTEGER NOT NULL,
      recorded_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS token_usage_samples_by_time ON token_usage_samples (recorded_at);
    CREATE TABLE IF NOT EXISTS code_line_samples (
      session_id TEXT NOT NULL,
      kind TEXT NOT NULL,
      lines INTEGER NOT NULL,
      recorded_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS code_line_samples_by_time ON code_line_samples (recorded_at);
    CREATE TABLE IF NOT EXISTS agent_errors (
      session_id TEXT NOT NULL,
      kind TEXT NOT NULL,
      source TEXT NOT NULL,
      detail TEXT,
      occurred_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS agent_errors_by_time ON agent_errors (occurred_at);
  `)
  // Added after the first release; a database from before gets the columns on start.
  const sessionColumns = database.prepare('PRAGMA table_info(agent_sessions)').all().map((column) => String(column.name))
  const addedColumns = ['title', 'folder', 'launcher', 'terminal_app', 'launching_app', 'billing', 'api_host', 'start_id', 'project_id', 'project_name', 'project_thread_id']
  addedColumns
    .filter((column) => !sessionColumns.includes(column))
    .forEach((column) => database.exec(`ALTER TABLE agent_sessions ADD COLUMN ${column} TEXT`))
  const sampleColumns = database.prepare('PRAGMA table_info(token_usage_samples)').all().map((column) => String(column.name))
  const addedSampleColumns = ['machine_token_id', 'account', 'launch_hint', 'skill', 'subagent', 'query_source']
  addedSampleColumns
    .filter((column) => !sampleColumns.includes(column))
    .forEach((column) => database.exec(`ALTER TABLE token_usage_samples ADD COLUMN ${column} TEXT`))
}

const agentSessionStates: AgentSessionState[] = ['working', 'waiting', 'idle', 'ended', 'inactive']
const tokenTypes: TokenType[] = ['input', 'output', 'cacheRead', 'cacheCreation']

const toState = (value: string): AgentSessionState => agentSessionStates.find((state) => state === value) ?? 'idle'
const toTokenType = (value: string): TokenType => tokenTypes.find((tokenType) => tokenType === value) ?? 'input'

const readText = (row: Record<string, unknown>, column: string): string => String(row[column] ?? '')
const readOptionalText = (row: Record<string, unknown>, column: string): string | null =>
  typeof row[column] === 'string' ? row[column] : null

const toProject = (row: Record<string, unknown>): ClaudeProject | null => {
  const projectId = readOptionalText(row, 'project_id')
  return projectId === null
    ? null
    : { projectId, name: readOptionalText(row, 'project_name'), threadId: readOptionalText(row, 'project_thread_id') }
}

const toStoredSession = (row: Record<string, unknown>): StoredSession => {
  const owner = readOptionalText(row, 'repository_owner')
  const name = readOptionalText(row, 'repository_name')
  return {
    sessionId: readText(row, 'session_id'),
    provider: agentProviderOf(readText(row, 'provider')),
    repository: owner !== null && name !== null ? { owner, name } : null,
    branch: readOptionalText(row, 'branch'),
    title: readOptionalText(row, 'title'),
    folder: readOptionalText(row, 'folder'),
    origin: {
      launcher: readOptionalText(row, 'launcher'),
      terminal: readOptionalText(row, 'terminal_app'),
      launchingApp: readOptionalText(row, 'launching_app'),
      billing: sessionBillingOf(row.billing),
      apiHost: readOptionalText(row, 'api_host'),
      startId: readOptionalText(row, 'start_id'),
    },
    project: toProject(row),
    state: toState(readText(row, 'state')),
    startedAt: readText(row, 'started_at'),
    lastEventAt: readText(row, 'last_event_at'),
  }
}

// A cumulative series reports its running total each time; only the growth since the last
// report is new usage. A series restarted by the exporter comes with a new start time, so it
// gets a new key and starts from zero.
const seriesKeyOf = (point: TokenUsagePoint): string =>
  [
    [point.sessionId, point.model, point.tokenType, point.seriesStart],
    // Left out when nobody is named, so a series counted before these were read keeps its key.
    [point.skill, point.subagent, point.querySource].some((name) => name !== null) ? [point.skill, point.subagent, point.querySource] : [],
  ]
    .flat()
    .join('|')

const codeLinesSeriesKeyOf = (point: CodeLinesPoint): string =>
  ['code-lines', point.sessionId, point.model, point.kind, point.seriesStart].join('|')

/**
 * Creates the store of session events and token usage on a SQLite database.
 * @param database The database; its tables are created when missing.
 * @returns The activity store.
 */
export const createActivityStore = (database: DatabaseSync): ActivityStore => {
  createSchema(database)
  const upsertSession = database.prepare(`
    INSERT INTO agent_sessions (session_id, provider, repository_owner, repository_name, branch, title, folder, state, started_at, last_event_at,
      launcher, terminal_app, launching_app, billing, api_host, start_id,
      project_id, project_name, project_thread_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(session_id) DO UPDATE SET
      state = excluded.state,
      last_event_at = excluded.last_event_at,
      repository_owner = COALESCE(excluded.repository_owner, agent_sessions.repository_owner),
      repository_name = COALESCE(excluded.repository_name, agent_sessions.repository_name),
      branch = COALESCE(excluded.branch, agent_sessions.branch),
      title = COALESCE(agent_sessions.title, excluded.title),
      folder = COALESCE(excluded.folder, agent_sessions.folder),
      launcher = COALESCE(excluded.launcher, agent_sessions.launcher),
      terminal_app = COALESCE(excluded.terminal_app, agent_sessions.terminal_app),
      launching_app = COALESCE(excluded.launching_app, agent_sessions.launching_app),
      billing = COALESCE(excluded.billing, agent_sessions.billing),
      api_host = COALESCE(excluded.api_host, agent_sessions.api_host),
      start_id = COALESCE(excluded.start_id, agent_sessions.start_id),
      project_id = COALESCE(excluded.project_id, agent_sessions.project_id),
      project_name = COALESCE(excluded.project_name, agent_sessions.project_name),
      project_thread_id = COALESCE(excluded.project_thread_id, agent_sessions.project_thread_id)
  `)
  const insertEvent = database.prepare('INSERT INTO agent_session_events (session_id, state, occurred_at) VALUES (?, ?, ?)')
  const readSeries = database.prepare('SELECT tokens FROM token_usage_series WHERE series_key = ?')
  const writeSeries = database.prepare(
    'INSERT INTO token_usage_series (series_key, tokens) VALUES (?, ?) ON CONFLICT(series_key) DO UPDATE SET tokens = excluded.tokens',
  )
  const insertSample = database.prepare(
    `INSERT INTO token_usage_samples (session_id, model, token_type, tokens, recorded_at, machine_token_id, account, launch_hint, skill, subagent, query_source)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
  const insertCodeLines = database.prepare('INSERT INTO code_line_samples (session_id, kind, lines, recorded_at) VALUES (?, ?, ?, ?)')
  const insertError = database.prepare('INSERT INTO agent_errors (session_id, kind, source, detail, occurred_at) VALUES (?, ?, ?, ?, ?)')

  const growthOf = (point: Pick<TokenUsagePoint, 'isCumulative' | 'value'>, seriesKey: string): number => {
    if (!point.isCumulative) return point.value
    const previousRow = readSeries.get(seriesKey)
    const previousTokens = typeof previousRow?.tokens === 'number' ? previousRow.tokens : 0
    writeSeries.run(seriesKey, point.value)
    return Math.max(0, point.value - previousTokens)
  }

  const inTransaction = (write: () => void): void => {
    database.exec('BEGIN')
    try {
      write()
      database.exec('COMMIT')
    } catch (error) {
      database.exec('ROLLBACK')
      throw error
    }
  }

  return {
    recordEvent: (event: AgentEvent) => {
      upsertSession.run(
        event.sessionId,
        event.provider,
        event.repository?.owner ?? null,
        event.repository?.name ?? null,
        event.branch,
        event.title,
        event.folder,
        event.state,
        event.occurredAt,
        event.occurredAt,
        event.origin.launcher,
        event.origin.terminal,
        event.origin.launchingApp,
        event.origin.billing,
        event.origin.apiHost,
        event.origin.startId,
        event.project?.projectId ?? null,
        event.project?.name ?? null,
        event.project?.threadId ?? null,
      )
      insertEvent.run(event.sessionId, event.state, event.occurredAt)
    },
    recordTokenUsage: (points, machineTokenId) =>
      inTransaction(() =>
        points
          .map((point) => ({ point, newTokens: growthOf(point, seriesKeyOf(point)) }))
          .filter(({ newTokens }) => newTokens > 0)
          .forEach(({ point, newTokens }) =>
            insertSample.run(
              point.sessionId,
              point.model,
              point.tokenType,
              newTokens,
              point.observedAt,
              machineTokenId,
              point.account,
              point.launchHint,
              point.skill,
              point.subagent,
              point.querySource,
            ),
          ),
      ),
    recordCodeLines: (points) =>
      inTransaction(() =>
        points
          .map((point) => ({ point, newLines: growthOf(point, codeLinesSeriesKeyOf(point)) }))
          .filter(({ newLines }) => newLines > 0)
          .forEach(({ point, newLines }) => insertCodeLines.run(point.sessionId, point.kind, newLines, point.observedAt)),
      ),
    recordErrors: (errors) =>
      inTransaction(() =>
        errors.forEach((error) => insertError.run(error.sessionId, error.kind, error.source, error.detail, error.occurredAt)),
      ),
    readSessions: () => database.prepare('SELECT * FROM agent_sessions').all().map(toStoredSession),
    readEventsSince: (since) =>
      database
        .prepare('SELECT session_id, state, occurred_at FROM agent_session_events WHERE occurred_at >= ? ORDER BY occurred_at')
        .all(since)
        .map(
          (row): StoredEvent => ({
            sessionId: readText(row, 'session_id'),
            state: toState(readText(row, 'state')),
            occurredAt: readText(row, 'occurred_at'),
          }),
        ),
    readTokenSamplesSince: (since) =>
      database
        .prepare('SELECT * FROM token_usage_samples WHERE recorded_at >= ? ORDER BY rowid')
        .all(since)
        .map(
          (row): StoredTokenSample => ({
            sessionId: readText(row, 'session_id'),
            model: readText(row, 'model'),
            tokenType: toTokenType(readText(row, 'token_type')),
            tokens: Number(row.tokens ?? 0),
            recordedAt: readText(row, 'recorded_at'),
            machineTokenId: readOptionalText(row, 'machine_token_id'),
            account: readOptionalText(row, 'account'),
            launchHint: readOptionalText(row, 'launch_hint'),
            skill: readOptionalText(row, 'skill'),
            subagent: readOptionalText(row, 'subagent'),
            querySource: readOptionalText(row, 'query_source'),
          }),
        ),
    readCodeLinesSince: (since) =>
      database
        .prepare('SELECT session_id, kind, SUM(lines) AS lines FROM code_line_samples WHERE recorded_at >= ? GROUP BY session_id, kind')
        .all(since)
        .map(
          (row): StoredCodeLines => ({
            sessionId: readText(row, 'session_id'),
            kind: readText(row, 'kind') === 'removed' ? 'removed' : 'added',
            lines: Number(row.lines ?? 0),
          }),
        ),
    readErrorsSince: (since) =>
      database
        .prepare('SELECT * FROM agent_errors WHERE occurred_at >= ? ORDER BY occurred_at DESC')
        .all(since)
        .map(
          (row): AgentError => ({
            sessionId: readText(row, 'session_id'),
            kind: readText(row, 'kind') === 'api' ? 'api' : 'tool',
            source: readText(row, 'source'),
            detail: readOptionalText(row, 'detail'),
            occurredAt: readText(row, 'occurred_at'),
          }),
        ),
  }
}
