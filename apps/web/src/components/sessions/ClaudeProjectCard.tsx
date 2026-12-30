import { ExternalLinkIcon } from '@radix-ui/react-icons'
import { Badge, Card, Flex, Heading, Link, Text } from '@radix-ui/themes'
import { createColumnHelper } from '@tanstack/react-table'
import type { AgentSessionSummary } from '@dashi/contracts'
import { SortableTable } from '@/components/tables/SortableTable'
import type { sortableTableFeatures } from '@/components/tables/sortable-table-features'
import { claudeProjectUrl } from '@/lib/claude-projects'
import { formatCompactCount, formatCost, formatTimeAgo, sessionStateColors, sessionStateLabels } from '@/lib/presentation'
import { sessionDetail, sessionLabel } from '@/lib/session-timeline'
import type { ClaudeProjectGroup } from '@/lib/types'
import { activityColumns, stateAndIssueColumns } from './session-columns'

const columnHelper = createColumnHelper<typeof sortableTableFeatures, AgentSessionSummary>()

const threadColumns = (now: number) =>
  columnHelper.columns([
    columnHelper.accessor((session) => sessionLabel(session), {
      id: 'thread',
      header: 'Thread',
      sortFn: 'alphanumeric',
      cell: ({ row, getValue }) => (
        <>
          <Text as="div" size="2" weight="medium">
            {row.original.project === null ? (
              getValue()
            ) : (
              <Link href={claudeProjectUrl(row.original.project)} target="_blank" rel="noopener noreferrer">
                {getValue()}
              </Link>
            )}
          </Text>
          <Text as="div" size="1" color="gray">
            {sessionDetail(row.original)}
          </Text>
        </>
      ),
    }),
    ...stateAndIssueColumns,
    ...activityColumns(now),
  ])

interface ClaudeProjectCardProps {
  project: ClaudeProjectGroup
  now: number
}

/** One Claude project: its name linking to Claude, how many of its threads are running or waiting, and the threads. */
export const ClaudeProjectCard = ({ project, now }: ClaudeProjectCardProps) => (
  <Card size="1">
    <Flex direction="column" gap="3">
      <Flex justify="between" align="center" gap="3" wrap="wrap" className="card-heading">
        <Flex direction="column" gap="1">
          <Heading as="h2" size="3" weight="medium">
            <Link href={claudeProjectUrl({ projectId: project.projectId, threadId: null })} target="_blank" rel="noopener noreferrer">
              {project.name} <ExternalLinkIcon />
            </Link>
          </Heading>
          <Text size="1" color="gray">
            Last active {formatTimeAgo(project.lastEventAt, now)} · {formatCompactCount(project.totalTokens)} tokens · {formatCost(project.cost)}
          </Text>
        </Flex>
        <Flex gap="2">
          {project.waitingCount > 0 && (
            <Badge color={sessionStateColors.waiting} variant="soft" radius="full">
              {project.waitingCount} {sessionStateLabels.waiting.toLowerCase()}
            </Badge>
          )}
          <Badge color="gray" variant="soft" radius="full">
            {project.ongoingCount} of {project.sessions.length} open
          </Badge>
        </Flex>
      </Flex>
      <SortableTable
        columns={threadColumns(now)}
        rows={project.sessions}
        rowKeyOf={(session) => session.sessionId}
        numericColumnIds={['tokens', 'cost']}
      />
    </Flex>
  </Card>
)
