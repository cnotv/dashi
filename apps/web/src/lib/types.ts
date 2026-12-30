import type {
  DesignDetails,
  DesignoAuthorization,
  DesignoDisconnection,
  DesignsOverview,
  DesignSummary,
  RepositorySettings,
  ProcessesReport,
  LineTotals,
  CostTotals,
  AgentSessionState,
  StartAgent,
  ChatDelivery,
  ChatMessage,
  Board,
  BoardCard,
  CreatedMachineToken,
  EpicTicket,
  IssueReference,
  IssueStatus,
  MachineTokenSummary,
  MachineTokenKind,
  MachinePlatform,
  OpenRouterModel,
  NetlifyStatus,
  PreviewMediaKind,
  PairingApproval,
  PairingDescription,
  PullRequestFiles,
  PullRequestSummary,
  SessionChat,
  RepositoryReference,
  RoutineSettings,
  RoutineTestResult,
  ServedScriptInfo,
  SessionStartDetails,
  SecretSummary,
  TicketAgent,
  TicketAgentLine,
  SecretEntryChange,
  CreatedSecretEntry,
  NewSecretEntry,
  SessionState,
  SecretTestResult,
  SessionsOverview,
  SessionStart,
  SessionStartSubmission,
  NewIssueRequest,
  CreatedIssue,
  HeadlessPermissionMode,
  StartAttachment,
  StartTarget,
  StartOptions,
  UsageReport,
  WorkflowSkillsPullRequest,
  WorkflowSkillsStatus,
  VaultState,
} from '@dashi/contracts'

// What a start runs on: the agent's own default (the laptop's Claude login, or OpenCode's
// configured model), a Claude model alias or id, an OpenRouter model on the laptop's own key, or an OpenCode provider model.
export type StartModelSource = 'default' | 'claude' | 'openrouter' | 'opencode'

export interface StartChoices {
  target: StartTarget | null
  // Read through agentFor: only an unattended laptop start can run OpenCode.
  agent: StartAgent
  permissionMode: HeadlessPermissionMode
  modelSource: StartModelSource
  // As picked; read through openRouterModelFor before it is sent.
  openRouterModel: string
  // As picked; read through opencodeModelFor before it is sent.
  opencodeModel: string
  // As picked; read through claudeModelFor before it is sent.
  claudeModel: string
}

// One ready ticket of an epic as the start-all confirmation shows it, with the start it would send.
export interface EpicStartPlan {
  number: number
  title: string
  request: SessionStartSubmission
  // Why this start cannot go as planned (the place is not set up, the model is wrong), or null.
  problem: string | null
  // Why the ticket's Agent: line was not used, or null when it was or there is none.
  lineProblem: string | null
}

// What became of one ticket's start; a failed one carries why.
export interface EpicStartOutcome {
  number: number
  state: SessionStart['state']
  message: string | null
}

export interface PickedAttachment {
  attachment: StartAttachment
  byteSize: number
}

export type RadixColor = 'gray' | 'blue' | 'indigo' | 'amber' | 'red' | 'green' | 'jade' | 'sky' | 'orange' | 'purple'

export type GateRingGroup = 'failure' | 'pending' | 'success' | 'other'

export interface GateRingSegment {
  group: GateRingGroup
  gateCount: number
  startFraction: number
  lengthFraction: number
}

export interface StartTargetAvailability {
  isAvailable: boolean
  hint: string | null
}

export interface ScriptDownloadInput {
  dashboardUrl: string
  scriptPath: string
  fileName: string
  scriptSha256: string
  platform: MachinePlatform
}

export interface RunnerSetupInput {
  dashboardUrl: string
  runnerToken: string
  scriptSha256: string
  platform: MachinePlatform
}

export interface LogoParticle {
  x: number
  y: number
  radius: number
  concentration: number
}

export interface RepositoryWorkflowSkills {
  repository: RepositoryReference
  status: WorkflowSkillsStatus
}

export interface RepositoryBoardCard {
  card: BoardCard
  repository: RepositoryReference
}

export type EpicTicketState = 'blocked' | 'ready' | 'in-progress' | 'closed'

export interface TicketRow {
  ticket: EpicTicket
  // How many tickets it waits beneath; 0 for a ticket nothing in the epic blocks.
  depth: number
}

export interface EpicViewRow {
  number: number
  title: string
  url: string
  depth: number
  state: EpicTicketState
  // The tickets still holding it back; empty once it is closed.
  blockers: IssueReference[]
  pullRequestNumber: number | null
  pullRequestUrl: string | null
  // What the ticket's Agent: line says; a closed ticket has none.
  agentLine: TicketAgentLine
}

export interface RepositoryBoardColumn {
  status: IssueStatus
  cards: RepositoryBoardCard[]
}

export type ToastTone = 'success' | 'error'

export interface ToastMessage {
  toastId: number
  text: string
  tone: ToastTone
}

export interface ToastApi {
  notifySuccess: (text: string) => void
  notifyError: (errorOrText: unknown) => void
}

export interface DashboardApi {
  signInUrl: string
  readSession: () => Promise<SessionState>
  signOut: () => Promise<void>
  readVault: () => Promise<VaultState>
  setUpVault: (passphrase: string) => Promise<VaultState>
  unlockVault: (passphrase: string) => Promise<VaultState>
  lockVault: () => Promise<VaultState>
  listSecrets: () => Promise<SecretSummary[]>
  addSecretEntry: (name: string, newEntry: NewSecretEntry) => Promise<CreatedSecretEntry>
  updateSecretEntry: (name: string, entryId: string, change: SecretEntryChange) => Promise<void>
  useSecretEntry: (name: string, entryId: string) => Promise<void>
  deleteSecretEntry: (name: string, entryId: string) => Promise<void>
  testSecretEntry: (name: string, entryId: string) => Promise<SecretTestResult>
  listRepositories: () => Promise<RepositoryReference[]>
  readRepositorySettings: () => Promise<RepositorySettings>
  setRepositoryMonitored: (repository: RepositoryReference, isMonitored: boolean) => Promise<void>
  readDesigns: () => Promise<DesignsOverview>
  readDesignDetails: (fileId: string) => Promise<DesignDetails>
  designPictureUrl: (picture: DesignPictureChoice) => string
  // Answers where the browser goes next: Designo's consent page.
  connectDesigno: (address: string) => Promise<DesignoAuthorization>
  disconnectDesigno: () => Promise<DesignoDisconnection>
  readProcesses: (hours: number) => Promise<ProcessesReport>
  readBoard: (repository: RepositoryReference, refresh: boolean) => Promise<Board>
  pullRequestMediaUrl: (repository: RepositoryReference, pullRequest: PullRequestSummary, kind: PreviewMediaKind) => string
  mergePullRequest: (repository: RepositoryReference, pullRequest: PullRequestSummary) => Promise<void>
  closePullRequest: (repository: RepositoryReference, pullRequest: PullRequestSummary) => Promise<void>
  setPullRequestDraft: (repository: RepositoryReference, pullRequest: PullRequestSummary, isDraft: boolean) => Promise<void>
  readPullRequestFiles: (repository: RepositoryReference, pullRequest: PullRequestSummary) => Promise<PullRequestFiles>
  readNetlifyStatus: (repository: RepositoryReference) => Promise<NetlifyStatus>
  enableNetlify: (repository: RepositoryReference) => Promise<NetlifyStatus>
  readWorkflowSkills: (repository: RepositoryReference) => Promise<WorkflowSkillsStatus>
  addWorkflowSkills: (repository: RepositoryReference) => Promise<WorkflowSkillsPullRequest>
  readSessions: (hours: number) => Promise<SessionsOverview>
  readSessionChat: (target: ChatTarget) => Promise<SessionChat>
  sendChatMessage: (target: ChatTarget, text: string) => Promise<ChatDelivery>
  readUsage: (days: number) => Promise<UsageReport>
  listMachineTokens: (kind: MachineTokenKind) => Promise<MachineTokenSummary[]>
  createMachineToken: (kind: MachineTokenKind, label: string) => Promise<CreatedMachineToken>
  revokeMachineToken: (kind: MachineTokenKind, tokenId: string) => Promise<void>
  readStartOptions: (repository: RepositoryReference) => Promise<StartOptions>
  listOpenRouterModels: () => Promise<OpenRouterModel[]>
  listSessionStarts: () => Promise<SessionStart[]>
  startSession: (submission: SessionStartSubmission) => Promise<SessionStart>
  createIssue: (repository: RepositoryReference, newIssue: NewIssueRequest) => Promise<CreatedIssue>
  setTicketAgent: (repository: RepositoryReference, issueNumber: number, choice: TicketAgent) => Promise<void>
  readSessionStart: (startId: string) => Promise<SessionStartDetails>
  retrySessionStart: (startId: string) => Promise<SessionStart>
  testRoutine: (repository: RepositoryReference) => Promise<RoutineTestResult>
  readRunnerScriptInfo: () => Promise<ServedScriptInfo>
  readCliScriptInfo: () => Promise<ServedScriptInfo>
  describePairing: (userCode: string) => Promise<PairingDescription>
  approvePairing: (approval: PairingApproval) => Promise<void>
  readRoutineSettings: (repository: RepositoryReference) => Promise<RoutineSettings>
  saveRoutineSettings: (repository: RepositoryReference, routineId: string, token: string) => Promise<void>
  deleteRoutineSettings: (repository: RepositoryReference) => Promise<void>
}

export interface DesignFilters {
  search: string
  onlyCommented: boolean
}

export interface DesignPictureChoice {
  design: DesignSummary
  size: 'card' | 'page'
  // The first page when left out.
  pageId?: string
}

export type ProcessKind = 'agent' | 'ci'

// An agent session or a CI run, as one row of the Processes table.
export interface ProcessRow {
  rowKey: string
  kind: ProcessKind
  title: string
  url: string | null
  repository: RepositoryReference | null
  branch: string | null
  pullRequestNumber: number | null
  // The agent, or the workflow of a CI run.
  runBy: string
  skills: string[]
  subagents: string[]
  statusLabel: string
  statusColor: RadixColor
  startedAt: string
  durationMilliseconds: number
  lines: LineTotals | null
  pullRequestLines: LineTotals | null
  // Null for an agent that reports no errors, and for a CI run, whose status says whether it failed.
  errorCount: number | null
  cost: CostTotals | null
  hasProblem: boolean
}

export interface ProcessFilters {
  kind: ProcessKind | 'all'
  repositoryKey: string | null
  onlyProblems: boolean
}

export interface ProcessTotals {
  sessionCount: number
  ciRunCount: number
  failedCiRunCount: number
  finishedCiRunCount: number
  errorCount: number
  lines: LineTotals
  cost: CostTotals
}

export type ChartedSessionState = Extract<AgentSessionState, 'working' | 'waiting' | 'idle'>

export interface TimelineBar {
  barKey: string
  state: ChartedSessionState
  startedAt: string
  endedAt: string
  leftPercent: number
  widthPercent: number
}

export interface TimelineLane {
  sessionId: string
  state: AgentSessionState
  bars: TimelineBar[]
}

export interface TimeTick {
  tickKey: string
  label: string
  leftPercent: number
}

export interface SessionTimelineLayout {
  lanes: TimelineLane[]
  ticks: TimeTick[]
}

export interface ConnectSnippetInput {
  dashboardUrl: string
  ingestToken: string
}

export interface RuntimeConfiguration {
  isDemoMode: boolean
  apiBaseUrl: string
}

export type DemoPullRequestOutcome = 'merged' | 'closed' | 'draft' | 'ready'

export type DiffLineKind = 'hunk' | 'added' | 'removed' | 'context' | 'note'

export interface DiffLine {
  lineKey: string
  kind: DiffLineKind
  oldLineNumber: number | null
  newLineNumber: number | null
  text: string
}

export type ChatTimelineItem = { itemKey: string; source: 'transcript'; message: ChatMessage } | { itemKey: string; source: 'pending'; delivery: ChatDelivery }

// A chat is opened on a session whose hooks report to Dashi, or on a laptop start from the board
// whose Claude session the runner finds from its worktree.
export type ChatTarget = { kind: 'session'; sessionId: string } | { kind: 'start'; startId: string }

export interface ChatSubject {
  target: ChatTarget
  title: string
  detail: string
  badgeLabel: string
  badgeColor: RadixColor
}

export type DataSourceId =
  | 'claude-code-hooks'
  | 'codex-notify'
  | 'opencode-reporter'
  | 'claude-code-otel'
  | 'github-graphql'
  | 'github-actions'
  | 'claude-code-routines'
  | 'laptop-runner'
  | 'workflow-status-hook'
  | 'dashi-machine-token'
  | 'designo'

export interface DataSource {
  label: string
  // What this source sends or answers, and the Dashi route that receives it.
  description: string
  docsUrl: string
}

export interface CredentialDocLink {
  label: string
  url: string
}

export type MachineGuideName = 'machine-setup' | 'connect-claude-code' | 'laptop-runner'

// What Dashi does with a credential, shown under it on the Credentials page.
export interface CredentialGuide {
  isUsedByDashi: boolean
  usedFor: string
  // Each API call Dashi makes with it, method and path first.
  calls: string[]
  permissions: string[]
  docs: CredentialDocLink[]
}
