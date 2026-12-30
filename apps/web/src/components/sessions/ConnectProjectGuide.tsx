import { Card, Code, Flex, Heading, Link, Text } from '@radix-ui/themes'
import { Link as RouterLink } from 'react-router'
import { CopyableSnippet } from '@/components/credentials/CopyableSnippet'
import { SetupStep } from '@/components/credentials/SetupStep'
import { cloudEnvironmentVariables } from '@/lib/connect-snippet'
import { dashboardAddress } from '@/lib/runtime-configuration'

/** What to set up on claude.ai so a project's threads report to this dashboard. */
export const ConnectProjectGuide = () => (
  <Card size="2">
    <Flex direction="column" gap="4">
      <Flex direction="column" gap="1">
        <Heading as="h2" size="3" weight="medium">
          Connect a Claude project
        </Heading>
        <Text size="2" color="gray">
          Claude has no way to list your projects, so a project appears here once one of its threads reports to Dashi.
          Threads run in Claude&rsquo;s cloud, so this dashboard needs an address the internet can reach, not localhost.
        </Text>
      </Flex>
      <SetupStep stepNumber={1}>
        <Text size="2">
          On{' '}
          <Link href="https://claude.ai/customize/plugins" target="_blank" rel="noopener noreferrer">
            claude.ai, Customize, Plugins
          </Link>
          , choose Add, Add marketplace, Add from a repository, enter <Code>cnotv/agent-base</Code>, then install its{' '}
          <Code>workflow</Code> plugin. Threads load the plugins of your account, not the ones a repository names.
        </Text>
      </SetupStep>
      <SetupStep stepNumber={2}>
        <Text size="2">
          Create an ingest token on{' '}
          <Link asChild>
            <RouterLink to="/credentials">Credentials</RouterLink>
          </Link>
          , under Connect Claude Code. It can only report, never read.
        </Text>
      </SetupStep>
      <SetupStep stepNumber={3}>
        <Text size="2">
          In the project&rsquo;s settings, open its cloud environment. Add <Code>{new URL(dashboardAddress()).hostname}</Code> to the
          allowed domains, and these variables with your token in place of both <Code>&lt;ingest token&gt;</Code>:
        </Text>
        <CopyableSnippet snippet={cloudEnvironmentVariables({ dashboardUrl: dashboardAddress(), ingestToken: '<ingest token>' })} />
      </SetupStep>
      <SetupStep stepNumber={4}>
        <Text size="2">Start a new thread in the project. Threads already open keep their old settings.</Text>
      </SetupStep>
    </Flex>
  </Card>
)
