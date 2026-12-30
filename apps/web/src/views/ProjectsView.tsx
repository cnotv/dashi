import { Callout, Flex } from '@radix-ui/themes'
import { useSearchParams } from 'react-router'
import { SourceTags } from '@/components/charts/SourceTags'
import { ClaudeProjectCard } from '@/components/sessions/ClaudeProjectCard'
import { ConnectProjectGuide } from '@/components/sessions/ConnectProjectGuide'
import { WindowPicker } from '@/components/sessions/WindowPicker'
import { useSessionsOverview } from '@/hooks/useActivity'
import { claudeProjectGroupsFrom } from '@/lib/claude-projects'
import { windowHoursFrom } from '@/lib/time-window'

// Threads rest for days between messages, so the page opens on the widest window.
const defaultWindowHours = 168

/** The Projects page: each Claude project whose threads report here, with its threads, or how to connect one. */
export const ProjectsView = () => {
  const [searchParams, setSearchParams] = useSearchParams()
  const windowHours = windowHoursFrom(searchParams.get('hours'), defaultWindowHours)
  const { resource: overview, errorMessage, isStale } = useSessionsOverview(windowHours)
  const projects = overview === null ? [] : claudeProjectGroupsFrom(overview.sessions)

  return (
    <Flex direction="column" gap="5">
      <Flex gap="3" align="center" wrap="wrap">
        <WindowPicker windowHours={windowHours} onChange={(hours) => setSearchParams({ hours }, { replace: true })} />
        <SourceTags sourceIds={['claude-code-hooks', 'claude-code-otel']} />
      </Flex>

      {errorMessage && (
        <Callout.Root color="red" variant="surface">
          <Callout.Text>{errorMessage}</Callout.Text>
        </Callout.Root>
      )}

      {overview && (
        <Flex direction="column" gap="4" className={isStale ? 'chart-stale' : undefined}>
          {projects.length === 0 && (
            <>
              <Callout.Root color="gray" variant="surface">
                <Callout.Text>No thread of a Claude project reported in this window.</Callout.Text>
              </Callout.Root>
              <ConnectProjectGuide />
            </>
          )}
          {projects.map((project) => (
            <ClaudeProjectCard key={project.projectId} project={project} now={Date.parse(overview.generatedAt)} />
          ))}
        </Flex>
      )}
    </Flex>
  )
}
