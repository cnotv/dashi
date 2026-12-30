import { Card, Flex, Table, Text } from '@radix-ui/themes'
import type { AgentError, AgentSessionSummary } from '@dashi/contracts'
import { SourceTags } from '@/components/charts/SourceTags'
import { formatTimeAgo } from '@/lib/presentation'
import { sessionLabel } from '@/lib/session-timeline'

const shownErrorCount = 50

interface AgentErrorsTableProps {
  errors: AgentError[]
  sessions: AgentSessionSummary[]
  generatedAt: string
}

/** The newest failed API requests and tool calls, each with the session it happened in. */
export const AgentErrorsTable = ({ errors, sessions, generatedAt }: AgentErrorsTableProps) => {
  const sessionsById = new Map(sessions.map((session) => [session.sessionId, session]))
  const nameOf = (sessionId: string): string => {
    const session = sessionsById.get(sessionId)
    return session === undefined ? 'Unknown session' : sessionLabel(session)
  }
  return (
    <Card size="1">
      <Flex direction="column" gap="3">
        <Flex direction="column" gap="1" className="card-heading">
          <Text size="2" weight="medium">
            Agent errors
          </Text>
          <SourceTags sourceIds={['claude-code-otel']} note={errors.length > shownErrorCount ? `The newest ${shownErrorCount} of ${errors.length}` : undefined} />
        </Flex>
        {errors.length === 0 ? (
          <Text size="2" color="gray" className="card-heading">
            No failed API request or tool call was reported. A machine connected before errors were collected has to be connected again to report them.
          </Text>
        ) : (
          <Table.Root variant="ghost" size="2">
            <Table.Header>
              <Table.Row>
                <Table.ColumnHeaderCell>When</Table.ColumnHeaderCell>
                <Table.ColumnHeaderCell>What failed</Table.ColumnHeaderCell>
                <Table.ColumnHeaderCell>Detail</Table.ColumnHeaderCell>
                <Table.ColumnHeaderCell>Session</Table.ColumnHeaderCell>
              </Table.Row>
            </Table.Header>
            <Table.Body>
              {errors.slice(0, shownErrorCount).map((error, errorIndex) => (
                <Table.Row key={`${error.sessionId}-${error.occurredAt}-${errorIndex}`}>
                  <Table.Cell>
                    <Text color="gray">{formatTimeAgo(error.occurredAt, Date.parse(generatedAt))}</Text>
                  </Table.Cell>
                  <Table.Cell>{error.kind === 'api' ? `API request, ${error.source}` : `Tool, ${error.source}`}</Table.Cell>
                  <Table.Cell>{error.detail ?? <Text color="gray">Not reported</Text>}</Table.Cell>
                  <Table.Cell>{nameOf(error.sessionId)}</Table.Cell>
                </Table.Row>
              ))}
            </Table.Body>
          </Table.Root>
        )}
      </Flex>
    </Card>
  )
}
