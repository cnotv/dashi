import { Badge, Button, Link, Text } from '@radix-ui/themes'
import { useState } from 'react'
import type { WorkflowSkillsStatus } from '@dashi/contracts'

interface WorkflowPluginCellProps {
  isMonitored: boolean
  // Undefined while it loads, or when GitHub would not say.
  status: WorkflowSkillsStatus | undefined
  onEnable: () => Promise<void>
}

/** Whether a repository enables agent-base's workflow plugin, with the button that opens the pull request enabling it. */
export const WorkflowPluginCell = ({ isMonitored, status, onEnable }: WorkflowPluginCellProps) => {
  const [isOpening, setIsOpening] = useState(false)
  if (!isMonitored || status === undefined) return <Text color="gray">Not checked</Text>
  if (status.state === 'current') {
    return (
      <Badge color="green" variant="soft" radius="full">
        Enabled
      </Badge>
    )
  }
  if (status.state === 'pull-request-open' && status.pullRequestUrl !== null) {
    return (
      <Link href={status.pullRequestUrl} target="_blank" rel="noopener noreferrer">
        Pull request open
      </Link>
    )
  }
  return (
    <Button
      size="1"
      variant="soft"
      title={status.state === 'copied' ? 'Opens a pull request that removes the copies of the plugin\u2019s skills' : 'Opens a pull request that enables the plugin'}
      loading={isOpening}
      onClick={() => {
        setIsOpening(true)
        void onEnable().finally(() => setIsOpening(false))
      }}
    >
      {status.state === 'copied' ? 'Fix in a PR' : 'Enable in a PR'}
    </Button>
  )
}
