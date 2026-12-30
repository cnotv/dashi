import type { AgentError, AgentProvider, AgentSessionState, RepositoryReference } from '@dashi/contracts'
import type {
  AgentEvent,
  CodeLinesPoint,
  CounterPoint,
  HookHeaders,
  HookPayload,
  OtlpKeyValue,
  OtlpLogsRequest,
  OtlpMetricsRequest,
  ProjectPrompt,
  SessionOrigin,
  TextRedactor,
  TokenType,
  TokenUsagePoint,
} from './types.ts'
import type { CloudHookMessage } from '../session-chat/types.ts'
import { sessionBillingOf } from './origin.ts'
import { projectPromptOf } from './project-prompt.ts'

// Claude Code's own counter, and the one Dashi's OpenCode reporter sends.
const tokenUsageMetricNames = ['claude_code.token.usage', 'dashi.token.usage']
const tokenTypes: TokenType[] = ['input', 'output', 'cacheRead', 'cacheCreation']
const cumulativeTemporalities = [2, 'AGGREGATION_TEMPORALITY_CUMULATIVE']

const stateByClaudeHookEvent: Record<string, AgentSessionState> = {
  SessionStart: 'idle',
  UserPromptSubmit: 'working',
  Notification: 'waiting',
  Stop: 'idle',
  SessionEnd: 'ended',
}

// Covers https, ssh and scp-style remotes, and proxy remotes such as
// http://proxy@127.0.0.1:port/git/<owner>/<name>: the last two path segments are the repository.
const remoteRepositoryPattern = /[:/]([^/:]+)\/([^/]+?)(?:\.git)?\/?$/

/**
 * Reads the owner and name from a git remote, whether https, ssh or a proxy address.
 * @param remote The remote URL the hook sent.
 * @returns The repository, or null when the remote is missing or unreadable.
 */
export const repositoryFromRemote = (remote: string | undefined): RepositoryReference | null => {
  const remoteMatch = remote === undefined ? null : remoteRepositoryPattern.exec(remote.trim())
  return remoteMatch?.[1] && remoteMatch[2] ? { owner: remoteMatch[1], name: remoteMatch[2] } : null
}

const stateByOpenCodeReport: Record<string, AgentSessionState> = {
  'session.created': 'idle',
  'chat.message': 'working',
  'session.idle': 'idle',
  'permission.asked': 'waiting',
  'permission.replied': 'working',
  'session.deleted': 'ended',
}

// OpenCode retries a failed model call on its own, so a retry is still work in progress.
const stateByOpenCodeStatus: Record<string, AgentSessionState> = { busy: 'working', retry: 'working', idle: 'idle' }

/**
 * Reads an agent's name as the hooks, the store and the usage rows spell it; anything else is Claude Code,
 * the agent that reported before the others could.
 * @param value The name.
 * @returns The agent.
 */
export const agentProviderOf = (value: string | undefined): AgentProvider => (value === 'codex' || value === 'opencode' ? value : 'claude')

const openCodeStateFor = (payload: HookPayload): AgentSessionState | null => {
  if (payload.type === 'session.status') return payload.status === undefined ? null : (stateByOpenCodeStatus[payload.status] ?? null)
  return payload.type === undefined ? null : (stateByOpenCodeReport[payload.type] ?? null)
}

const stateFor = (provider: AgentProvider, payload: HookPayload): AgentSessionState | null => {
  if (provider === 'codex') return payload.type === 'agent-turn-complete' ? 'idle' : null
  if (provider === 'opencode') return openCodeStateFor(payload)
  return payload.hook_event_name === undefined ? null : (stateByClaudeHookEvent[payload.hook_event_name] ?? null)
}

// A title is a glance at what the session was asked, so only the first line of the first prompt
// is kept, never the rest of it.
const titleCharacters = 80

const titleFrom = (provider: AgentProvider, payload: HookPayload, projectPrompt: ProjectPrompt | null): string | null => {
  const prompt = provider === 'codex' ? payload['input-messages']?.[0] : payload.prompt
  const titleSource = projectPrompt === null ? prompt : (projectPrompt.threadTitle ?? projectPrompt.personMessage)
  const firstLine = titleSource
    ?.split('\n')
    .map((line) => line.trim())
    .find((line) => line !== '')
  if (firstLine === undefined) return null
  return firstLine.length <= titleCharacters ? firstLine : `${firstLine.slice(0, titleCharacters - 1).trimEnd()}…`
}

const folderFrom = (cwd: string | undefined): string | null => {
  const folder = cwd?.trim().replace(/[\\/]+$/, '').split(/[\\/]/).at(-1) ?? ''
  return folder === '' ? null : folder
}

const emptyToNull = (value: string | undefined): string | null => {
  const trimmed = value?.trim() ?? ''
  return trimmed === '' || trimmed === 'HEAD' ? null : trimmed
}

const startIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const originValueCharacters = 120

// A header from the hook is shown on the page, so only one short printable line is kept.
const originValueOf = (value: string | undefined): string | null => {
  const trimmedValue = value?.trim() ?? ''
  return trimmedValue === '' || trimmedValue.length > originValueCharacters || /[^\x20-\x7e]/.test(trimmedValue) ? null : trimmedValue
}

const originFrom = (headers: HookHeaders): SessionOrigin => {
  const startId = originValueOf(headers.startId)
  return {
    launcher: originValueOf(headers.launcher),
    terminal: originValueOf(headers.terminal),
    launchingApp: originValueOf(headers.app),
    billing: sessionBillingOf(headers.billing),
    apiHost: originValueOf(headers.apiHost),
    startId: startId !== null && startIdPattern.test(startId) ? startId : null,
  }
}

/**
 * Turns a Claude Code hook, a Codex notification or an OpenCode report into a session event.
 * @param payload The hook's JSON body.
 * @param headers The provider, branch and remote the hook sent alongside it.
 * @param occurredAt When the event arrived.
 * @returns The event, or null for a hook that says nothing about the session's state.
 */
export const agentEventFrom = (payload: HookPayload, headers: HookHeaders, occurredAt: string): AgentEvent | null => {
  const provider = agentProviderOf(headers.provider)
  const sessionId = provider === 'codex' ? payload['thread-id'] : payload.session_id
  const state = stateFor(provider, payload)
  if (sessionId === undefined || state === null) return null
  const projectPrompt = provider === 'claude' ? projectPromptOf(payload.prompt) : null
  return {
    sessionId,
    provider,
    state,
    repository: repositoryFromRemote(headers.remote),
    branch: emptyToNull(headers.branch),
    title: titleFrom(provider, payload, projectPrompt),
    folder: folderFrom(payload.cwd ?? headers.cwd),
    origin: originFrom(headers),
    project: projectPrompt?.project ?? null,
    occurredAt,
  }
}

/**
 * Picks the line of conversation a Claude Code hook carries: the prompt it was given, or the
 * final reply of the turn that just ended. Of a Claude project's prompt only the person's own words count.
 * @param payload The hook's JSON body.
 * @returns The message, or null for a hook that carries neither.
 */
export const hookChatMessageOf = (payload: HookPayload): CloudHookMessage | null => {
  if (payload.hook_event_name === 'UserPromptSubmit' && payload.prompt !== undefined) {
    const projectPrompt = projectPromptOf(payload.prompt)
    const text = projectPrompt === null ? payload.prompt : projectPrompt.personMessage
    return text === null ? null : { role: 'user', text }
  }
  if (payload.hook_event_name === 'Stop' && payload.last_assistant_message !== undefined) {
    return { role: 'assistant', text: payload.last_assistant_message }
  }
  return null
}

const attributeValue = (attributes: OtlpKeyValue[], key: string): string | null => {
  const found = attributes.find((attribute) => attribute.key === key)?.value
  if (found === undefined) return null
  if (found.stringValue !== undefined) return found.stringValue
  if (found.intValue !== undefined) return String(found.intValue)
  if (found.boolValue !== undefined) return String(found.boolValue)
  return null
}

const accountFrom = (attributes: OtlpKeyValue[]): string | null => {
  const organizationId = attributeValue(attributes, 'organization.id')
  return attributeValue(attributes, 'user.email') ?? (organizationId === null ? null : `org:${organizationId}`)
}

// A cloud session is told apart first: it runs in Claude's cloud whatever entrypoint started it.
const launchHintFrom = (attributes: OtlpKeyValue[]): string | null => {
  const cloudSessionId = attributeValue(attributes, 'ccr.session.id')
  return cloudSessionId === null ? attributeValue(attributes, 'app.entrypoint') : `cloud:${cloudSessionId}`
}

const isTokenType = (value: string | null): value is TokenType => tokenTypes.some((tokenType) => tokenType === value)

const nanosecondsToIso = (value: string | number | undefined, fallback: string): string => {
  const milliseconds = Math.floor(Number(value ?? 0) / 1_000_000)
  return Number.isFinite(milliseconds) && milliseconds > 0 ? new Date(milliseconds).toISOString() : fallback
}

const counterPointsFrom = (request: OtlpMetricsRequest, metricNames: string[], receivedAt: string): CounterPoint[] =>
  request.resourceMetrics.flatMap((resourceMetric) =>
    resourceMetric.scopeMetrics.flatMap((scopeMetric) =>
      scopeMetric.metrics
        .filter((metric) => metricNames.includes(metric.name) && metric.sum !== undefined)
        .flatMap((metric) =>
          (metric.sum?.dataPoints ?? []).map(
            (dataPoint): CounterPoint => ({
              attributes: [...(resourceMetric.resource?.attributes ?? []), ...dataPoint.attributes],
              value: Math.round(Number(dataPoint.asInt ?? dataPoint.asDouble ?? 0)),
              isCumulative: cumulativeTemporalities.includes(metric.sum?.aggregationTemporality ?? 0),
              seriesStart: nanosecondsToIso(dataPoint.startTimeUnixNano, receivedAt),
              observedAt: nanosecondsToIso(dataPoint.timeUnixNano, receivedAt),
            }),
          ),
        )
        .filter((point) => Number.isFinite(point.value) && point.value >= 0),
    ),
  )

/**
 * Picks Claude Code's token counts out of an OTLP metrics export.
 * @param request The parsed OTLP request.
 * @param receivedAt When it arrived, used when a data point carries no time.
 * @returns One point per session, model, token type and spender.
 */
export const tokenUsagePointsFrom = (request: OtlpMetricsRequest, receivedAt: string): TokenUsagePoint[] =>
  counterPointsFrom(request, tokenUsageMetricNames, receivedAt).flatMap(({ attributes, ...counter }): TokenUsagePoint[] => {
    const sessionId = attributeValue(attributes, 'session.id')
    const tokenType = attributeValue(attributes, 'type')
    if (sessionId === null || !isTokenType(tokenType)) return []
    return [
      {
        ...counter,
        sessionId,
        tokenType,
        model: attributeValue(attributes, 'model') ?? 'unknown',
        account: accountFrom(attributes),
        launchHint: launchHintFrom(attributes),
        skill: attributeValue(attributes, 'skill.name'),
        subagent: attributeValue(attributes, 'agent.name'),
        querySource: attributeValue(attributes, 'query_source'),
      },
    ]
  })

/**
 * Picks the lines Claude Code's edits added and removed out of an OTLP metrics export.
 * @param request The parsed OTLP request.
 * @param receivedAt When it arrived, used when a data point carries no time.
 * @returns One point per session, model and kind of change.
 */
export const codeLinesPointsFrom = (request: OtlpMetricsRequest, receivedAt: string): CodeLinesPoint[] =>
  counterPointsFrom(request, ['claude_code.lines_of_code.count'], receivedAt).flatMap(({ attributes, ...counter }): CodeLinesPoint[] => {
    const sessionId = attributeValue(attributes, 'session.id')
    const kind = attributeValue(attributes, 'type')
    if (sessionId === null || (kind !== 'added' && kind !== 'removed')) return []
    return [{ ...counter, sessionId, kind, model: attributeValue(attributes, 'model') ?? 'unknown' }]
  })

const errorDetailCharacters = 300

const errorDetailFrom = (parts: (string | null)[], redact: TextRedactor): string | null => {
  const detail = redact(parts.filter((part) => part !== null).join(' ')).replace(/\s+/g, ' ').trim()
  return detail === '' ? null : detail.slice(0, errorDetailCharacters)
}

/**
 * Picks failed API requests and failed tool calls out of an OTLP logs export. Every other event,
 * prompts included, is dropped here and never stored.
 * @param request The parsed OTLP request.
 * @param receivedAt When it arrived, used when an event carries no time.
 * @param redact Scrubs stored credentials out of the error text.
 * @returns One error per failure.
 */
export const agentErrorsFrom = (request: OtlpLogsRequest, receivedAt: string, redact: TextRedactor): AgentError[] =>
  request.resourceLogs
    .flatMap((resourceLog) => resourceLog.scopeLogs.flatMap((scopeLog) => scopeLog.logRecords))
    .flatMap(({ attributes, body, timeUnixNano }): AgentError[] => {
      const sessionId = attributeValue(attributes, 'session.id')
      const eventName = (attributeValue(attributes, 'event.name') ?? body?.stringValue ?? '').replace(/^claude_code\./, '')
      const occurredAt = nanosecondsToIso(timeUnixNano, receivedAt)
      if (sessionId === null) return []
      if (eventName === 'api_error') {
        const detail = errorDetailFrom([attributeValue(attributes, 'status_code'), attributeValue(attributes, 'error')], redact)
        return [{ sessionId, kind: 'api', source: attributeValue(attributes, 'model') ?? 'unknown', detail, occurredAt }]
      }
      if (eventName === 'tool_result' && attributeValue(attributes, 'success') === 'false') {
        const detail = errorDetailFrom([attributeValue(attributes, 'error') ?? attributeValue(attributes, 'error_type')], redact)
        return [{ sessionId, kind: 'tool', source: attributeValue(attributes, 'tool_name') ?? 'unknown', detail, occurredAt }]
      }
      return []
    })
