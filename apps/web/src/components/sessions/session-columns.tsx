import { Badge, Link, Text } from '@radix-ui/themes'
import { createColumnHelper } from '@tanstack/react-table'
import type { AgentSessionSummary } from '@dashi/contracts'
import type { sortableTableFeatures } from '@/components/tables/sortable-table-features'
import {
  formatCompactCount,
  formatCost,
  formatFullCount,
  formatTimeAgo,
  gitHubIssueUrl,
  sessionStateColors,
  sessionStateLabels,
} from '@/lib/presentation'
import { sessionStateOrder } from '@/lib/session-timeline'

const columnHelper = createColumnHelper<typeof sortableTableFeatures, AgentSessionSummary>()

/** The state and issue columns every table of sessions shows. */
export const stateAndIssueColumns = columnHelper.columns([
  columnHelper.accessor((session) => sessionStateOrder[session.state], {
    id: 'state',
    header: 'State',
    sortFn: 'basic',
    cell: ({ row }) => (
      <Badge color={sessionStateColors[row.original.state]} variant="soft" radius="full">
        {sessionStateLabels[row.original.state]}
      </Badge>
    ),
  }),
  columnHelper.accessor((session) => session.issueNumber ?? 0, {
    id: 'issue',
    header: 'Issue',
    sortFn: 'basic',
    cell: ({ row }) =>
      row.original.repository && row.original.issueNumber !== null ? (
        <Link href={gitHubIssueUrl(row.original.repository, row.original.issueNumber)} target="_blank" rel="noopener noreferrer">
          #{row.original.issueNumber}
        </Link>
      ) : (
        <Text color="gray">None</Text>
      ),
  }),
])

/**
 * The columns that say when a session last did something and what it spent.
 * @param now The current time in milliseconds.
 * @returns The last activity, tokens and cost columns.
 */
export const activityColumns = (now: number) =>
  columnHelper.columns([
    columnHelper.accessor('lastEventAt', {
      header: 'Last activity',
      sortFn: 'alphanumeric',
      cell: ({ getValue }) => <Text color="gray">{formatTimeAgo(getValue(), now)}</Text>,
    }),
    columnHelper.accessor((session) => session.tokens.total, {
      id: 'tokens',
      header: 'Tokens',
      sortFn: 'basic',
      cell: ({ row, getValue }) =>
        row.original.provider === 'codex' ? (
          <Text color="gray" title="Codex sends no token metrics">
            n/a
          </Text>
        ) : (
          <span title={`${formatFullCount(getValue())} tokens`}>{formatCompactCount(getValue())}</span>
        ),
    }),
    columnHelper.accessor((session) => session.cost.usd, {
      id: 'cost',
      header: 'Cost',
      sortFn: 'basic',
      cell: ({ row }) => (
        <span title={row.original.cost.unpricedTokens > 0 ? `${formatFullCount(row.original.cost.unpricedTokens)} tokens have no price` : undefined}>
          {formatCost(row.original.cost)}
        </span>
      ),
    }),
  ])
