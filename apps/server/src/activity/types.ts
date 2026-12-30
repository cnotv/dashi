import type { z } from 'zod'
import type {
  AgentError,
  AgentProvider,
  AgentSessionState,
  ClaudeProject,
  RepositoryReference,
  SessionStart,
} from '@dashi/contracts'
import type { MachineTokenStore } from '../machine-tokens/types.ts'
import type { CloudHookMessage } from '../session-chat/types.ts'
import type { hookPayloadSchema, keyValueSchema, modelPriceTableSchema, otlpLogsSchema, otlpMetricsSchema } from './schema.ts'

export type HookPayload = z.infer<typeof hookPayloadSchema>
export type OtlpMetricsRequest = z.infer<typeof otlpMetricsSchema>
export type OtlpLogsRequest = z.infer<typeof otlpLogsSchema>
export type OtlpKeyValue = z.infer<typeof keyValueSchema>
export type ModelPriceTable = z.infer<typeof modelPriceTableSchema>

export type TokenType = 'input' | 'output' | 'cacheRead' | 'cacheCreation'

export interface HookHeaders {
  provider: string | undefined
  branch: string | undefined
  remote: string | undefined
  cwd: string | undefined
  launcher: string | undefined
  terminal: string | undefined
  app: string | undefined
  billing: string | undefined
  apiHost: string | undefined
  startId: string | undefined
}

// What started a session and what pays for it, as the status hook reads them from its environment.
export interface SessionOrigin {
  // CLAUDE_CODE_ENTRYPOINT, such as cli, sdk-ts or claude-vscode.
  launcher: string | null
  // TERM_PROGRAM, such as iTerm.app.
  terminal: string | null
  // A macOS bundle id or a process name, such as com.example.CodePilot or iTerm2.
  launchingApp: string | null
  billing: SessionBilling | null
  // The host of ANTHROPIC_BASE_URL, such as openrouter.ai.
  apiHost: string | null
  // Set by Dashi's runner on the sessions it starts from the board.
  startId: string | null
}

export type SessionBilling = 'api-key' | 'bedrock' | 'vertex' | 'foundry' | 'claude-login' | 'chatgpt-login'

export interface AgentEvent {
  sessionId: string
  provider: AgentProvider
  state: AgentSessionState
  repository: RepositoryReference | null
  branch: string | null
  title: string | null
  folder: string | null
  origin: SessionOrigin
  project: ClaudeProject | null
  occurredAt: string
}

// What a prompt from a Claude project says besides its envelope.
export interface ProjectPrompt {
  project: ClaudeProject
  threadTitle: string | null
  // What the person wrote, or null for a prompt that carries only Claude's own events.
  personMessage: string | null
}

// One data point of a counter, before it is known what it counts.
export interface CounterPoint {
  attributes: OtlpKeyValue[]
  value: number
  isCumulative: boolean
  seriesStart: string
  observedAt: string
}

// What inside a session spent the tokens; each is null when the agent did not say.
export interface TokenSpender {
  skill: string | null
  subagent: string | null
  // Claude Code's query_source, such as main, subagent or auxiliary.
  querySource: string | null
}

export type CodeLineKind = 'added' | 'removed'

export interface CodeLinesPoint extends Omit<CounterPoint, 'attributes'> {
  sessionId: string
  model: string
  kind: CodeLineKind
}

export interface StoredCodeLines {
  sessionId: string
  kind: CodeLineKind
  lines: number
}

export interface TokenUsagePoint extends TokenSpender {
  sessionId: string
  model: string
  tokenType: TokenType
  value: number
  isCumulative: boolean
  seriesStart: string
  observedAt: string
  // The user's email, else `org:` and the organization id; null when nobody is signed in.
  account: string | null
  // `cloud:` and the cloud session id when it runs in Claude's cloud, else the entrypoint, such as cli.
  launchHint: string | null
}

export interface StoredSession {
  sessionId: string
  provider: AgentProvider
  repository: RepositoryReference | null
  branch: string | null
  title: string | null
  folder: string | null
  origin: SessionOrigin
  project: ClaudeProject | null
  state: AgentSessionState
  startedAt: string
  lastEventAt: string
}

export interface StoredEvent {
  sessionId: string
  state: AgentSessionState
  occurredAt: string
}

export interface StoredTokenSample extends TokenSpender {
  sessionId: string
  model: string
  tokenType: TokenType
  tokens: number
  recordedAt: string
  machineTokenId: string | null
  account: string | null
  launchHint: string | null
}

export interface ActivityStore {
  recordEvent: (event: AgentEvent) => void
  recordTokenUsage: (points: TokenUsagePoint[], machineTokenId: string | null) => void
  recordCodeLines: (points: CodeLinesPoint[]) => void
  recordErrors: (errors: AgentError[]) => void
  readSessions: () => StoredSession[]
  readEventsSince: (since: string) => StoredEvent[]
  readTokenSamplesSince: (since: string) => StoredTokenSample[]
  readCodeLinesSince: (since: string) => StoredCodeLines[]
  readErrorsSince: (since: string) => AgentError[]
}

export interface ActivityDependencies {
  activityStore: ActivityStore
  ingestTokens: MachineTokenStore
  now: () => number
  // What a million tokens of each model cost; a model missing from it shows tokens and no cost.
  modelPrices: ModelPriceTable
}

// Hands a cloud session's hook to its chat: the session id in the payload, the cloud session it
// runs in, and the prompt or reply it carried.
export type CloudHookRecorder = (hookSessionId: string, cloudSessionId: string, message: CloudHookMessage | null) => void

export type UsageStart = Pick<SessionStart, 'startId' | 'repository' | 'target' | 'sessionUrl'>

export interface UsageSourceLookups {
  modelPrices: ModelPriceTable
  // The label of a machine token, or null once it has been revoked.
  machineLabelOf: (tokenId: string) => string | null
  starts: UsageStart[]
}

export interface SessionLookups extends Pick<UsageSourceLookups, 'starts' | 'modelPrices'> {
  codeLines: StoredCodeLines[]
  errors: AgentError[]
}

// Scrubs stored credentials out of text before it is kept.
export type TextRedactor = (text: string) => string
