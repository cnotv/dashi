export interface RepositoryReference {
  owner: string
  name: string
}

// A repository the reader can turn on or off on the Repositories page.
export interface RepositoryChoice extends RepositoryReference {
  isMonitored: boolean
}

export interface RepositorySettings {
  repositories: RepositoryChoice[]
  // Why the list may be missing repositories, such as nobody being signed in with GitHub.
  notice: string | null
}

export type GateState = 'success' | 'failure' | 'pending' | 'neutral' | 'skipped'

export interface CheckGate {
  name: string
  state: GateState
  url: string | null
}

export type GateOverallState = 'none' | 'passing' | 'running' | 'failing'

export interface GateSummary {
  passed: number
  failed: number
  pending: number
  total: number
  overallState: GateOverallState
}

export type ReviewDecision = 'APPROVED' | 'CHANGES_REQUESTED' | 'REVIEW_REQUIRED' | null

export type Mergeable = 'MERGEABLE' | 'CONFLICTING' | 'UNKNOWN'

export type MediaKind = 'image' | 'video'

// What a pull request's preview recording can hold: its screenshot and video, and the base
// branch's screenshot of the same route, to compare it with.
export type PreviewMediaKind = MediaKind | 'before'

export interface PullRequestMedia {
  hasImage: boolean
  hasVideo: boolean
}

export type ChangedFileStatus = 'added' | 'removed' | 'modified' | 'renamed' | 'copied' | 'changed' | 'unchanged'

export interface ChangedFile {
  filename: string
  previousFilename: string | null
  status: ChangedFileStatus
  additions: number
  deletions: number
  patch: string | null
  blobUrl: string
}

export interface PullRequestFiles {
  files: ChangedFile[]
  isTruncated: boolean
}

export interface PullRequestSummary {
  number: number
  title: string
  url: string
  isDraft: boolean
  headRefName: string
  headSha: string | null
  reviewDecision: ReviewDecision
  mergeable: Mergeable
  body: string
  updatedAt: string
  gates: CheckGate[]
  gateSummary: GateSummary
  media: PullRequestMedia
  previewUrl: string | null
}

export interface IssueLabel {
  name: string
  color: string
}

export type IssueState = 'open' | 'closed'

// An issue another issue points at: its epic, one of its sub-issues or one of its blockers.
export interface IssueReference {
  number: number
  title: string
  url: string
  state: IssueState
}

// What a ticket's `Agent: <agent> <target> [model]` line asks for. The model is free text, matched
// against the patterns a start accepts; null leaves it to the agent's default.
export interface TicketAgent {
  agent: StartAgent
  target: StartTarget
  model: string | null
}

// What the line of an issue body says: nothing, a choice, or text that is not one, with why. A
// ticket with no line and a rule in the routing file that fits it is proposed that rule's choice
// until the owner writes a line; an explicit line always wins.
export type TicketAgentLine =
  | { state: 'missing' }
  | { state: 'set'; choice: TicketAgent }
  | { state: 'proposed'; choice: TicketAgent; reason: string }
  | { state: 'invalid'; text: string; problem: string }

export interface IssueSummary {
  number: number
  title: string
  url: string
  updatedAt: string
  closedAt: string | null
  labels: IssueLabel[]
  linkedPullRequestNumbers: number[]
  // The epic this ticket is a sub-issue of; null for an issue outside any epic.
  parent: Omit<IssueReference, 'state'> | null
  subIssues: IssueReference[]
  blockedBy: IssueReference[]
  agentLine: TicketAgentLine
}

export type IssueStatus =
  | 'no-pull-request'
  | 'draft'
  | 'checks-running'
  | 'checks-failing'
  | 'ready-for-review'
  | 'approved'
  | 'closed'

// A ticket of an epic shown inside the epic's card, with the pull request working on it if any.
export interface EpicTicket {
  issue: IssueSummary
  pullRequest: PullRequestSummary | null
}

export interface BoardCard {
  issues: IssueSummary[]
  pullRequest: PullRequestSummary | null
  status: IssueStatus
  // The open tickets of the epic this card shows, empty on every other card. A ticket without a
  // pull request has no card of its own and lives only here.
  tickets: EpicTicket[]
}

export interface BoardColumn {
  status: IssueStatus
  cards: BoardCard[]
}

export interface Board {
  repository: RepositoryReference
  columns: BoardColumn[]
  fetchedAt: string
}

// Whether a repository takes agent-base's workflow skills from the plugin its .claude/settings.json
// enables, and nothing else: undeclared when the settings do not enable it, copied when
// .claude/skills/ also holds a copy of a skill the plugin ships, which would load twice.
export type WorkflowSkillsState = 'current' | 'undeclared' | 'copied' | 'pull-request-open'

export interface WorkflowSkillsStatus {
  state: WorkflowSkillsState
  // The files under .claude/skills/ that copy a skill the plugin ships.
  copiedFileCount: number
  pullRequestUrl: string | null
}

export interface WorkflowSkillsPullRequest {
  number: number
  url: string
}

export type NetlifyStatus =
  | { state: 'active'; siteName: string; siteUrl: string; adminUrl: string }
  | { state: 'inactive' }
  | { state: 'missing-token' }

export type VaultMode = 'environment' | 'passphrase'

export interface VaultState {
  mode: VaultMode
  initialised: boolean
  unlocked: boolean
}

export interface SecretDefinition {
  name: string
  label: string
  description: string
  tokenPageUrl: string
}

// One stored token of a credential; a credential can hold several, and the one in use is the one
// the dashboard reads.
export interface SecretEntrySummary {
  entryId: string
  label: string
  lastFour: string
  isInUse: boolean
  updatedAt: string
}

export interface SecretSummary {
  name: string
  label: string
  description: string
  tokenPageUrl: string
  entries: SecretEntrySummary[]
}

export interface CreatedSecretEntry {
  entryId: string
}

export interface NewSecretEntry {
  label: string
  value: string
  // The first token of a credential is in use whatever this says.
  useNow: boolean
}

export interface SecretEntryChange {
  label?: string
  value?: string
}

export interface SecretTestResult {
  ok: boolean
  status: number | null
  message: string
}

export interface ApiError {
  error: string
}

export interface SignedInUser {
  login: string
  avatarUrl: string
}

export interface SessionState {
  signInRequired: boolean
  signInAvailable: boolean
  user: SignedInUser | null
}

export type AgentProvider = 'claude' | 'codex' | 'opencode'

// `inactive` is a session that never reported its end but has been silent too long to be
// running: a closed terminal, a crashed machine.
export type AgentSessionState = 'working' | 'waiting' | 'idle' | 'ended' | 'inactive'

export interface TokenTotals {
  input: number
  output: number
  cacheRead: number
  cacheCreation: number
  total: number
}

// What tokens cost in US dollars at the configured model prices. Tokens of a model with no price
// are counted apart, never guessed at, so a total with some of them reads as at least `usd`.
export interface CostTotals {
  usd: number
  unpricedTokens: number
}

// Lines an agent's edits added and removed, rewrites of the same line included.
export interface LineTotals {
  added: number
  removed: number
}

export interface AgentSessionSummary {
  sessionId: string
  provider: AgentProvider
  repository: RepositoryReference | null
  branch: string | null
  title: string | null
  folder: string | null
  issueNumber: number | null
  state: AgentSessionState
  startedAt: string
  lastEventAt: string
  tokens: TokenTotals
  cost: CostTotals
  // Null for an agent that reports no line counts.
  lines: LineTotals | null
  errorCount: number
  // The skills and subagents that spent the session's tokens, the largest share first.
  skills: string[]
  subagents: string[]
  // What started the session, such as "Dashi board (laptop runner)" or "CodePilot", and what paid for it.
  triggeredBy: string
  billedThrough: string
}

export interface SessionTimelineSegment {
  sessionId: string
  state: AgentSessionState
  startedAt: string
  endedAt: string
}

export interface SessionsOverview {
  sessions: AgentSessionSummary[]
  timeline: SessionTimelineSegment[]
  windowStartedAt: string
  generatedAt: string
}

export type AgentErrorKind = 'api' | 'tool'

export interface AgentError {
  sessionId: string
  kind: AgentErrorKind
  // The model of a failed API request, or the tool that failed.
  source: string
  detail: string | null
  occurredAt: string
}

export type CiRunState = 'running' | 'success' | 'failure' | 'cancelled' | 'other'

export interface CiRun {
  runId: number
  repository: RepositoryReference
  workflow: string
  title: string
  url: string
  // What triggered the run, such as push or pull_request.
  event: string
  branch: string | null
  pullRequestNumber: number | null
  state: CiRunState
  startedAt: string
  endedAt: string | null
}

// What a pull request changes against its base, whoever wrote it.
export interface PullRequestChange {
  repository: RepositoryReference
  number: number
  branch: string
  lines: LineTotals
}

export interface ProcessesReport {
  sessions: AgentSessionSummary[]
  ciRuns: CiRun[]
  pullRequests: PullRequestChange[]
  errors: AgentError[]
  // What could not be read from GitHub, one line each; the rest of the report still holds.
  problems: string[]
  windowStartedAt: string
  generatedAt: string
}

export interface UsageByRepository {
  repository: RepositoryReference | null
  tokens: TokenTotals
  cost: CostTotals
  sessionCount: number
}

export interface UsageByWork {
  repository: RepositoryReference | null
  branch: string | null
  issueNumber: number | null
  pullRequestNumber: number | null
  // What started its sessions and what paid for them, the largest share first.
  triggeredBy: string[]
  billedThrough: string[]
  tokens: TokenTotals
  cost: CostTotals
  sessionCount: number
}

export interface UsageByDay {
  day: string
  tokens: TokenTotals
  cost: CostTotals
}

export interface UsageByModel {
  model: string
  tokens: TokenTotals
  cost: CostTotals
}

// Tokens grouped by where they were spent: what triggered the session, what paid for it, the machine, or the agent.
export interface UsageBySource {
  sourceKey: string
  label: string
  // Why a row is partial or unknown, such as an agent that sends no token metrics.
  note: string | null
  sessionCount: number
  tokens: TokenTotals
}

// Tokens grouped by the skill or the subagent that spent them.
export interface UsageByPart {
  part: string
  sessionCount: number
  tokens: TokenTotals
  cost: CostTotals
}

export interface UsageReport {
  windowStartedAt: string
  generatedAt: string
  totals: TokenTotals
  totalCost: CostTotals
  sessionCount: number
  byRepository: UsageByRepository[]
  byWork: UsageByWork[]
  byDay: UsageByDay[]
  byModel: UsageByModel[]
  byTrigger: UsageBySource[]
  byBilling: UsageBySource[]
  byMachine: UsageBySource[]
  byAgent: UsageBySource[]
  bySkill: UsageByPart[]
  bySubagent: UsageByPart[]
}

export interface MachineTokenSummary {
  tokenId: string
  label: string
  createdAt: string
  lastUsedAt: string | null
}

export type MachineTokenKind = 'ingest' | 'runner'

export interface CreatedMachineToken {
  summary: MachineTokenSummary
  token: string
}

// The workflows a start names itself, because they already know their job: fixing a pull
// request's merge conflicts, and reviewing a pull request. Every other start leaves the workflow to
// the agent's start skill, which reads the request.
export type StartWorkflow = 'conflicts' | 'review'

export type StartTarget = 'laptop-remote-control' | 'laptop-headless' | 'laptop-cloud' | 'cloud-routine'

export type HeadlessPermissionMode = 'auto' | 'acceptEdits' | 'dontAsk'

// The agent a start runs: Claude Code anywhere, OpenCode only unattended on the laptop.
export type StartAgent = Exclude<AgentProvider, 'codex'>

// A model on OpenCode's own provider, as the start dialog offers it.
export interface OpenCodeModel {
  id: string
  name: string
}

// A model Claude Code starts can name, as the start dialog offers it.
export interface ClaudeModel {
  id: string
  name: string
}

export type SessionStartState = 'queued' | 'claimed' | 'started' | 'failed'

export interface SessionStartRequest {
  repository: RepositoryReference
  issueNumber: number | null
  pullRequestNumber: number | null
  // Null lets the agent pick the workflow.
  workflow: StartWorkflow | null
  target: StartTarget
  agent: StartAgent
  permissionMode: HeadlessPermissionMode
  // An OpenRouter model slug for an unattended laptop start, run on the laptop's own OpenRouter
  // key; null runs it on the laptop's Claude login.
  openRouterModel: string | null
  // An OpenCode provider model slug for an unattended OpenCode start; null uses OpenCode's default.
  opencodeModel: string | null
  // A claude --model alias or id for a Claude Code start on a laptop; null uses the login's default.
  // A start runs on at most one of the Claude, OpenRouter and OpenCode models.
  claudeModel: string | null
  note: string
}

// A file sent along with a start. It is never stored: the dashboard hands it to the session and drops it.
export interface StartAttachment {
  name: string
  mediaType: string
  base64: string
}

export interface SessionStartSubmission extends SessionStartRequest {
  attachments: StartAttachment[]
}

export interface NewIssueRequest {
  title: string
  body: string
}

export interface CreatedIssue {
  number: number
  url: string
}

export interface SessionStart extends SessionStartRequest {
  startId: string
  state: SessionStartState
  runnerLabel: string | null
  sessionUrl: string | null
  message: string | null
  createdAt: string
  updatedAt: string
}

export interface RunnerPresence {
  label: string
  lastSeenAt: string
  isOnline: boolean
}

// Laptop sessions get attachments as files; the others only take text, so theirs travel inside
// the prompt as base64 and have to stay small.
export interface AttachmentLimits {
  fileCount: number
  fileTargetBytes: number
  inlineTargetBytes: number
}

// A model OpenRouter serves, as the start dialog offers it. A free one costs nothing on the laptop's key.
export interface OpenRouterModel {
  id: string
  name: string
  isFree: boolean
}

export interface StartOptions {
  runners: RunnerPresence[]
  routineConfigured: boolean
  attachmentLimits: AttachmentLimits
}

export interface RoutineSettings {
  configured: boolean
  routineId: string | null
}

export type RoutineTestResult = { ok: true; sessionUrl: string } | { ok: false; message: string }

export interface SessionStartDetails {
  start: SessionStart
  firstMessage: string
}

export interface ServedScriptInfo {
  sha256: string
  byteLength: number
  sourcePath: string
}

export type ChatMessageRole = 'user' | 'assistant'

export type ChatMessageKind = 'text' | 'tool'

export interface ChatMessage {
  messageId: string
  role: ChatMessageRole
  kind: ChatMessageKind
  text: string
  toolName: string | null
  createdAt: string | null
}

// How the runner can put a message into a session: pasted into its tmux pane, by resuming an
// ended session headless, or queued into a cloud session with claude --cloud.
export type ChatDeliveryRoute = 'tmux' | 'resume' | 'cloud' | 'none'

export type ChatDeliveryState = 'queued' | 'sent' | 'delivered' | 'failed'

export interface ChatDelivery {
  deliveryId: string
  text: string
  state: ChatDeliveryState
  message: string | null
  createdAt: string
}

// A cloud session's conversation is what its hooks reported, so it is there with the laptop off.
export type SessionChatAvailability = 'runner-offline' | 'waiting-for-runner' | 'on-laptop' | 'not-on-laptop' | 'in-cloud'

export interface SessionChat {
  sessionId: string
  availability: SessionChatAvailability
  deliveryRoute: ChatDeliveryRoute
  sendBlocker: string | null
  messages: ChatMessage[]
  deliveries: ChatDelivery[]
  updatedAt: string | null
}

export type MachinePlatform = 'macos' | 'linux'

export interface PairingRequest {
  hostname: string
  platform: MachinePlatform
}

// The poll secret goes only to the CLI that asked; the code is what the person sees and approves.
export interface CreatedPairing {
  pairingId: string
  userCode: string
  pollSecret: string
  approvePath: string
  expiresAt: string
}

export interface PairingDescription {
  userCode: string
  hostname: string
  platform: MachinePlatform
  expiresAt: string
}

export interface PairingApproval {
  userCode: string
  label: string
  withRunner: boolean
}

export type PairingPoll = { state: 'pending' } | { state: 'approved'; label: string; ingestToken: string; runnerToken: string | null }

export interface MachineIdentity {
  kind: MachineTokenKind
  label: string
  lastUsedAt: string | null
}


export interface DesignSummary {
  fileId: string
  name: string
  updatedAt: string
  // Null when Designo listed the design but its comments could not be read.
  openCommentCount: number | null
}

// The address is the Designo server's origin, which the links to its designs are built on.
export type DesignsOverview =
  | { state: 'disconnected' }
  | { state: 'vault-locked'; address: string }
  | { state: 'signed-out'; address: string }
  | { state: 'connected'; address: string; designs: DesignSummary[]; readAt: string }

export interface DesignPage {
  pageId: string
  name: string
}

export interface DesignComment {
  commentId: string
  text: string
  author: string
  createdAt: string
}

export interface DesignDetails {
  pages: DesignPage[]
  comments: DesignComment[]
}

// Where the browser goes to allow Dashi in Designo.
export interface DesignoAuthorization {
  authorizeUrl: string
}

export interface DesignoDisconnection {
  // False when Designo could not be told, so its own list of connected agents still names Dashi.
  isRevoked: boolean
}
