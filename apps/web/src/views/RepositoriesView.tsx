import { ExternalLinkIcon } from '@radix-ui/react-icons'
import { Callout, Card, Flex, Link, Switch, Table, Text } from '@radix-ui/themes'
import { useMemo, useState } from 'react'
import type { RepositoryReference } from '@dashi/contracts'
import { AddRepositoryForm } from '@/components/repositories/AddRepositoryForm'
import { WorkflowPluginCell } from '@/components/repositories/WorkflowPluginCell'
import { useRepositorySettings } from '@/hooks/useRepositorySettings'
import { useToast } from '@/hooks/useToast'
import { useWorkflowSkills } from '@/hooks/useWorkflowSkills'
import { repositoryKey } from '@/lib/presentation'

const installationsUrl = 'https://github.com/settings/installations'

/** The Repositories page: which repositories Dashi monitors, and whether each enables the workflow plugin. */
export const RepositoriesView = () => {
  const { settings, errorMessage, setMonitored } = useRepositorySettings()
  const { notifyError, notifySuccess } = useToast()
  const [changingKey, setChangingKey] = useState<string | null>(null)
  const monitoredRepositories = useMemo(() => settings?.repositories.filter((repository) => repository.isMonitored) ?? [], [settings])
  const { entries, add } = useWorkflowSkills(monitoredRepositories)

  const change = async (repository: RepositoryReference, isMonitored: boolean): Promise<boolean> => {
    const key = repositoryKey(repository)
    setChangingKey(key)
    try {
      await setMonitored(repository, isMonitored)
      notifySuccess(isMonitored ? `Dashi now monitors ${key}` : `Dashi stopped monitoring ${key}`)
      return true
    } catch (changeError) {
      notifyError(changeError)
      return false
    } finally {
      setChangingKey(null)
    }
  }

  const enablePlugin = async (repository: RepositoryReference): Promise<void> => {
    try {
      const pullRequest = await add(repository)
      notifySuccess(`Opened pull request #${pullRequest.number} in ${repositoryKey(repository)}`)
    } catch (enableError) {
      notifyError(enableError)
    }
  }

  return (
    <Flex direction="column" gap="5" maxWidth="1000px">
      <Flex gap="3" align="center" justify="between" wrap="wrap">
        <Text size="2" color="gray">
          Monitored repositories appear on Issues and Processes, and can start sessions. Agent sessions are recorded from any repository.
        </Text>
        <AddRepositoryForm onAdd={(repository) => change(repository, true)} />
      </Flex>

      {errorMessage && (
        <Callout.Root color="red" variant="surface">
          <Callout.Text>{errorMessage}</Callout.Text>
        </Callout.Root>
      )}
      {settings?.notice && (
        <Callout.Root color="amber" variant="surface">
          <Callout.Text>{settings.notice}</Callout.Text>
        </Callout.Root>
      )}

      {settings && (
        <Card size="1">
          <Table.Root variant="ghost" size="2">
            <Table.Header>
              <Table.Row>
                <Table.ColumnHeaderCell>Monitored</Table.ColumnHeaderCell>
                <Table.ColumnHeaderCell>Repository</Table.ColumnHeaderCell>
                <Table.ColumnHeaderCell>Workflow plugin</Table.ColumnHeaderCell>
              </Table.Row>
            </Table.Header>
            <Table.Body>
              {settings.repositories.map((repository) => {
                const key = repositoryKey(repository)
                return (
                  <Table.Row key={key} align="center">
                    <Table.Cell>
                      <Switch
                        checked={repository.isMonitored}
                        disabled={changingKey !== null}
                        onCheckedChange={(isMonitored) => void change(repository, isMonitored)}
                        aria-label={`Monitor ${key}`}
                      />
                    </Table.Cell>
                    <Table.RowHeaderCell>
                      <Link href={`https://github.com/${key}`} target="_blank" rel="noopener noreferrer">
                        {key}
                      </Link>
                    </Table.RowHeaderCell>
                    <Table.Cell>
                      <WorkflowPluginCell
                        isMonitored={repository.isMonitored}
                        status={entries.find((entry) => repositoryKey(entry.repository) === key)?.status}
                        onEnable={() => enablePlugin(repository)}
                      />
                    </Table.Cell>
                  </Table.Row>
                )
              })}
            </Table.Body>
          </Table.Root>
        </Card>
      )}

      <Text size="2" color="gray">
        A repository is missing? Signed in with GitHub, Dashi only sees the ones its App is installed on.{' '}
        <Link href={installationsUrl} target="_blank" rel="noopener noreferrer">
          Change the App&apos;s repositories on GitHub <ExternalLinkIcon />
        </Link>
      </Text>
    </Flex>
  )
}
