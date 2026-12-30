import { Badge, Card, Flex, Link, Text } from '@radix-ui/themes'
import { createColumnHelper } from '@tanstack/react-table'
import { SourceTags } from '@/components/charts/SourceTags'
import { SortableTable } from '@/components/tables/SortableTable'
import type { sortableTableFeatures } from '@/components/tables/sortable-table-features'
import { formatCost, formatDuration, formatLines, formatTimeAgo, gitHubPullRequestUrl, repositoryKey } from '@/lib/presentation'
import type { ProcessRow } from '@/lib/types'

const columnHelper = createColumnHelper<typeof sortableTableFeatures, ProcessRow>()

const NotAvailable = () => <Text color="gray">n/a</Text>

const DetailLine = ({ label, names }: { label: string; names: string[] }) =>
  names.length > 0 && (
    <Text as="div" size="1" color="gray">
      {label}: {names.join(', ')}
    </Text>
  )

const processColumns = (now: number) =>
  columnHelper.columns([
    columnHelper.accessor('title', {
      header: 'Process',
      sortFn: 'alphanumeric',
      cell: ({ row: { original: process } }) => (
        <>
          <Text as="div" size="2" weight="medium">
            {process.url === null ? (
              process.title
            ) : (
              <Link href={process.url} target="_blank" rel="noopener noreferrer">
                {process.title}
              </Link>
            )}
          </Text>
          <Text as="div" size="1" color="gray">
            {[process.repository === null ? 'No repository' : repositoryKey(process.repository), process.branch]
              .filter((part) => part !== null)
              .join(' · ')}
          </Text>
        </>
      ),
    }),
    columnHelper.accessor('statusLabel', {
      header: 'Status',
      sortFn: 'alphanumeric',
      cell: ({ row: { original: process } }) => (
        <Badge color={process.statusColor} variant="soft" radius="full">
          {process.statusLabel}
        </Badge>
      ),
    }),
    columnHelper.accessor((process) => `${process.kind} ${process.runBy}`, {
      id: 'runBy',
      header: 'Run by',
      sortFn: 'alphanumeric',
      cell: ({ row: { original: process } }) => (
        <>
          <Text as="div" size="2">
            {process.kind === 'ci' ? `CI: ${process.runBy}` : process.runBy}
          </Text>
          <DetailLine label="Skills" names={process.skills} />
          <DetailLine label="Subagents" names={process.subagents} />
        </>
      ),
    }),
    columnHelper.accessor((process) => process.pullRequestNumber ?? 0, {
      id: 'pullRequest',
      header: 'Pull request',
      sortFn: 'basic',
      cell: ({ row: { original: process } }) =>
        process.repository !== null && process.pullRequestNumber !== null ? (
          <Link href={gitHubPullRequestUrl(process.repository, process.pullRequestNumber)} target="_blank" rel="noopener noreferrer">
            #{process.pullRequestNumber}
          </Link>
        ) : (
          <Text color="gray">None</Text>
        ),
    }),
    columnHelper.accessor((process) => Date.parse(process.startedAt), {
      id: 'startedAt',
      header: 'Started',
      sortFn: 'basic',
      cell: ({ row }) => <Text color="gray">{formatTimeAgo(row.original.startedAt, now)}</Text>,
    }),
    columnHelper.accessor('durationMilliseconds', {
      header: 'Duration',
      sortFn: 'basic',
      cell: ({ getValue }) => (getValue() < 60_000 ? '<1 min' : formatDuration(getValue())),
    }),
    columnHelper.accessor((process) => (process.lines?.added ?? 0) + (process.lines?.removed ?? 0), {
      id: 'lines',
      header: 'Lines',
      sortFn: 'basic',
      cell: ({ row: { original: process } }) => (
        <>
          <Text as="div" wrap="nowrap">
            {process.lines === null ? <NotAvailable /> : formatLines(process.lines)}
          </Text>
          {process.pullRequestLines !== null && (
            <Text as="div" size="1" color="gray" wrap="nowrap" title="What the whole pull request changes against its base">
              PR {formatLines(process.pullRequestLines)}
            </Text>
          )}
        </>
      ),
    }),
    columnHelper.accessor((process) => process.errorCount ?? 0, {
      id: 'errors',
      header: 'Errors',
      sortFn: 'basic',
      cell: ({ row: { original: process } }) =>
        process.errorCount === null ? <NotAvailable /> : <Text color={process.errorCount > 0 ? 'red' : undefined}>{process.errorCount}</Text>,
    }),
    columnHelper.accessor((process) => process.cost?.usd ?? 0, {
      id: 'cost',
      header: 'Cost',
      sortFn: 'basic',
      cell: ({ row: { original: process } }) => (process.cost === null ? <NotAvailable /> : formatCost(process.cost)),
    }),
  ])

interface ProcessesTableProps {
  rows: ProcessRow[]
  generatedAt: string
  isStale: boolean
}

/** Agent sessions and CI runs as one sortable table, with what each changed, cost and got wrong. */
export const ProcessesTable = ({ rows, generatedAt, isStale }: ProcessesTableProps) => (
  <Card size="1">
    <Flex direction="column" gap="3" className={isStale ? 'chart-stale' : undefined}>
      <Flex direction="column" gap="1" className="card-heading">
        <Text size="2" weight="medium">
          Sessions and CI runs
        </Text>
        <SourceTags
          sourceIds={['claude-code-hooks', 'claude-code-otel', 'github-actions', 'github-graphql']}
          note="Lines and errors: Claude Code only. An agent's lines include rewrites; the pull request's do not."
        />
      </Flex>
      {rows.length === 0 ? (
        <Text size="2" color="gray" className="card-heading">
          Nothing matches these filters in this window.
        </Text>
      ) : (
        <SortableTable
          columns={processColumns(Date.parse(generatedAt))}
          rows={rows}
          rowKeyOf={(row) => row.rowKey}
          numericColumnIds={['durationMilliseconds', 'lines', 'errors', 'cost']}
        />
      )}
    </Flex>
  </Card>
)
