import { Callout, Flex, Grid, SegmentedControl, Select, Switch, Text } from '@radix-ui/themes'
import { useSearchParams } from 'react-router'
import { StatTile } from '@/components/charts/StatTile'
import { AgentErrorsTable } from '@/components/processes/AgentErrorsTable'
import { ProcessesTable } from '@/components/processes/ProcessesTable'
import { useProcesses } from '@/hooks/useActivity'
import { formatCost, formatFullCount, formatLines, formatPercent, repositoryKey } from '@/lib/presentation'
import { filterProcessRows, processRowsFrom, processTotalsOf } from '@/lib/processes'
import type { ProcessFilters } from '@/lib/types'

const windowChoices = [
  { value: '6', label: '6 hours' },
  { value: '24', label: '24 hours' },
  { value: '168', label: '7 days' },
]
const kindChoices: { value: ProcessFilters['kind']; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'agent', label: 'Agents' },
  { value: 'ci', label: 'CI' },
]
const allRepositoriesKey = 'all'

/** The Processes page: agent sessions and CI runs together, with totals, filters kept in the address, and the errors behind them. */
export const ProcessesView = () => {
  const [searchParams, setSearchParams] = useSearchParams()
  const windowHours = Number(windowChoices.find((choice) => choice.value === searchParams.get('hours'))?.value ?? 24)
  const filters: ProcessFilters = {
    kind: kindChoices.find((choice) => choice.value === searchParams.get('kind'))?.value ?? 'all',
    repositoryKey: searchParams.get('repository'),
    onlyProblems: searchParams.get('problems') === '1',
  }
  const { resource: report, errorMessage, isStale } = useProcesses(windowHours)

  const setParameter = (name: string, value: string | null): void => {
    const otherParameters = [...searchParams].filter(([key]) => key !== name)
    setSearchParams(value === null ? otherParameters : [...otherParameters, [name, value]], { replace: true })
  }

  const allRows = report === null ? [] : processRowsFrom(report)
  const rows = filterProcessRows(allRows, filters)
  const totals = processTotalsOf(rows)
  const repositoryKeys = [
    ...new Set([
      ...allRows.flatMap((row) => (row.repository === null ? [] : [repositoryKey(row.repository)])),
      ...(filters.repositoryKey === null ? [] : [filters.repositoryKey]),
    ]),
  ].sort()
  const shownSessionIds = new Set(rows.filter((row) => row.kind === 'agent').map((row) => row.rowKey))
  const shownErrors = report?.errors.filter(
    (error) => shownSessionIds.has(`agent:${error.sessionId}`) || (filters.kind !== 'ci' && filters.repositoryKey === null),
  )

  return (
    <Flex direction="column" gap="5">
      <Flex gap="3" align="center" wrap="wrap">
        <SegmentedControl.Root value={String(windowHours)} onValueChange={(hours) => setParameter('hours', hours)} aria-label="Time window">
          {windowChoices.map((choice) => (
            <SegmentedControl.Item key={choice.value} value={choice.value}>
              {choice.label}
            </SegmentedControl.Item>
          ))}
        </SegmentedControl.Root>
        <SegmentedControl.Root
          value={filters.kind}
          onValueChange={(kind) => setParameter('kind', kind === 'all' ? null : kind)}
          aria-label="Kind of process"
        >
          {kindChoices.map((choice) => (
            <SegmentedControl.Item key={choice.value} value={choice.value}>
              {choice.label}
            </SegmentedControl.Item>
          ))}
        </SegmentedControl.Root>
        <Select.Root
          value={filters.repositoryKey ?? allRepositoriesKey}
          onValueChange={(key) => setParameter('repository', key === allRepositoriesKey ? null : key)}
        >
          <Select.Trigger aria-label="Repository" />
          <Select.Content>
            <Select.Item value={allRepositoriesKey}>All repositories</Select.Item>
            {repositoryKeys.map((key) => (
              <Select.Item key={key} value={key}>
                {key}
              </Select.Item>
            ))}
          </Select.Content>
        </Select.Root>
        <Text as="label" size="2">
          <Flex gap="2" align="center">
            <Switch checked={filters.onlyProblems} onCheckedChange={(isOn) => setParameter('problems', isOn ? '1' : null)} />
            Only failures and errors
          </Flex>
        </Text>
      </Flex>

      {errorMessage && (
        <Callout.Root color="red" variant="surface">
          <Callout.Text>{errorMessage}</Callout.Text>
        </Callout.Root>
      )}
      {report && report.problems.length > 0 && (
        <Callout.Root color="amber" variant="surface">
          {report.problems.map((problem) => (
            <Callout.Text key={problem}>{problem}</Callout.Text>
          ))}
        </Callout.Root>
      )}

      {report && (
        <>
          <Grid columns={{ initial: '2', md: '3', lg: '5' }} gap="4">
            <StatTile label="Agent sessions" value={formatFullCount(totals.sessionCount)} />
            <StatTile
              label="CI runs"
              value={formatFullCount(totals.ciRunCount)}
              detail={
                totals.finishedCiRunCount > 0
                  ? `${formatFullCount(totals.failedCiRunCount)} failed, ${formatPercent(totals.failedCiRunCount / totals.finishedCiRunCount)} of finished`
                  : undefined
              }
            />
            <StatTile label="Agent cost" value={formatCost(totals.cost)} detail="At API prices, not what a subscription charges" />
            <StatTile label="Lines by agents" value={formatLines(totals.lines)} detail="Claude Code edits, rewrites included" />
            <StatTile label="Agent errors" value={formatFullCount(totals.errorCount)} detail="Failed API requests and tool calls" />
          </Grid>
          <ProcessesTable rows={rows} generatedAt={report.generatedAt} isStale={isStale} />
          {filters.kind !== 'ci' && <AgentErrorsTable errors={shownErrors ?? []} sessions={report.sessions} generatedAt={report.generatedAt} />}
        </>
      )}
    </Flex>
  )
}
