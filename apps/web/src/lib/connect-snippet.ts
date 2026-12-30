import type { ConnectSnippetInput } from './types'

const agentBaseMarketplace = 'cnotv'

/** The commands that install the reporting plugin by hand, for when the settings alone do not. */
export const pluginInstallCommands = [
  'claude plugin marketplace add cnotv/agent-base',
  `claude plugin install workflow@${agentBaseMarketplace}`,
]

const reportingVariables = ({ dashboardUrl, ingestToken }: ConnectSnippetInput): Record<string, string> => {
  const baseUrl = dashboardUrl.replace(/\/+$/, '')
  return {
    DASHI_URL: baseUrl,
    DASHI_TOKEN: ingestToken,
    CLAUDE_CODE_ENABLE_TELEMETRY: '1',
    OTEL_METRICS_EXPORTER: 'otlp',
    OTEL_LOGS_EXPORTER: 'otlp',
    OTEL_EXPORTER_OTLP_PROTOCOL: 'http/json',
    OTEL_EXPORTER_OTLP_ENDPOINT: `${baseUrl}/api/telemetry`,
    OTEL_EXPORTER_OTLP_HEADERS: `Authorization=Bearer ${ingestToken}`,
    // Off by default; Usage needs it to tell a terminal session from VS Code or the Agent SDK.
    OTEL_METRICS_INCLUDE_ENTRYPOINT: 'true',
  }
}

/**
 * Builds the variables a Claude cloud environment needs so its sessions report to this dashboard,
 * the same ones a machine's settings get.
 * @param input The dashboard's address and the ingest token.
 * @returns One NAME=value line per variable.
 */
export const cloudEnvironmentVariables = (input: ConnectSnippetInput): string =>
  Object.entries(reportingVariables(input))
    .map(([name, value]) => `${name}=${value}`)
    .join('\n')

/**
 * Builds the ~/.claude/settings.json snippet that connects a machine to this dashboard.
 * Sessions are reported by the hook in agent-base's workflow plugin, so the snippet enables the
 * plugin as well as setting the variables: without it nothing is ever sent. Claude Code only
 * reads telemetry settings from the user's own settings (or managed settings and the shell),
 * never from a repository's .claude/settings.json, which is why all of it goes in the user file.
 * The hook reads the first two variables; the rest turn on token metrics.
 * @param input The dashboard's address and the ingest token.
 * @returns The snippet as formatted JSON.
 */
export const connectSnippet = (input: ConnectSnippetInput): string =>
  JSON.stringify(
    {
      extraKnownMarketplaces: {
        [agentBaseMarketplace]: { source: { source: 'github', repo: 'cnotv/agent-base' } },
      },
      enabledPlugins: { [`workflow@${agentBaseMarketplace}`]: true },
      env: reportingVariables(input),
    },
    null,
    2,
  )
