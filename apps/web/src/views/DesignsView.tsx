import { MagnifyingGlassIcon } from '@radix-ui/react-icons'
import { AlertDialog, Button, Callout, Flex, Grid, Link, Skeleton, Switch, Text, TextField } from '@radix-ui/themes'
import { Link as RouterLink, useSearchParams } from 'react-router'
import type { DesignsOverview } from '@dashi/contracts'
import { SourceTags } from '@/components/charts/SourceTags'
import { ConnectDesignoCard } from '@/components/designs/ConnectDesignoCard'
import { DesignCard } from '@/components/designs/DesignCard'
import { DesignDrawer } from '@/components/designs/DesignDrawer'
import { useDesigns } from '@/hooks/useDesigns'
import { useToast } from '@/hooks/useToast'
import { connectErrorMessages, filterDesigns } from '@/lib/designs'

const DisconnectButton = ({ address, onDisconnect }: { address: string; onDisconnect: () => void }) => (
  <AlertDialog.Root>
    <AlertDialog.Trigger>
      <Button variant="soft" color="gray">
        Disconnect
      </Button>
    </AlertDialog.Trigger>
    <AlertDialog.Content maxWidth="420px">
      <AlertDialog.Title>Disconnect Designo?</AlertDialog.Title>
      <AlertDialog.Description size="2">
        Dashi forgets its sign-in to {address}. Your designs stay as they are, and you can connect again at any time.
      </AlertDialog.Description>
      <Flex gap="3" mt="4" justify="end">
        <AlertDialog.Cancel>
          <Button variant="soft" color="gray">
            Cancel
          </Button>
        </AlertDialog.Cancel>
        <AlertDialog.Action>
          <Button color="red" onClick={onDisconnect}>
            Disconnect
          </Button>
        </AlertDialog.Action>
      </Flex>
    </AlertDialog.Content>
  </AlertDialog.Root>
)

interface ConnectedDesignsProps {
  overview: Extract<DesignsOverview, { state: 'connected' }>
  onDisconnect: () => void
}

const ConnectedDesigns = ({ overview, onDisconnect }: ConnectedDesignsProps) => {
  const [searchParams, setSearchParams] = useSearchParams()
  const filters = { search: searchParams.get('search') ?? '', onlyCommented: searchParams.get('comments') === '1' }
  const shownDesigns = filterDesigns(overview.designs, filters)
  const openDesign = overview.designs.find((design) => design.fileId === searchParams.get('design'))
  const now = Date.parse(overview.readAt)

  const setParameter = (name: string, value: string | null): void => {
    const otherParameters = [...searchParams].filter(([key]) => key !== name)
    setSearchParams(value === null ? otherParameters : [...otherParameters, [name, value]], { replace: true })
  }

  return (
    <>
      <Flex gap="4" align="center" wrap="wrap">
        <TextField.Root
          type="search"
          value={filters.search}
          onChange={(event) => setParameter('search', event.target.value || null)}
          placeholder="Search designs"
          aria-label="Search designs"
          className="design-search"
        >
          <TextField.Slot>
            <MagnifyingGlassIcon />
          </TextField.Slot>
        </TextField.Root>
        <Text as="label" size="2">
          <Flex gap="2" align="center">
            <Switch checked={filters.onlyCommented} onCheckedChange={(isOn) => setParameter('comments', isOn ? '1' : null)} />
            Only with open comments
          </Flex>
        </Text>
        <Flex gap="4" align="center" ml={{ initial: '0', md: 'auto' }}>
          <Link href={`${overview.address}/files`} target="_blank" rel="noopener noreferrer" size="2">
            {new URL(overview.address).host}
          </Link>
          <DisconnectButton address={overview.address} onDisconnect={onDisconnect} />
        </Flex>
      </Flex>
      {shownDesigns.length === 0 ? (
        <Text size="2" color="gray">
          {overview.designs.length === 0 ? 'There are no designs in Designo yet.' : 'No design matches.'}
        </Text>
      ) : (
        <Grid columns={{ initial: '1', xs: '2', md: '3', lg: '4' }} gap="4">
          {shownDesigns.map((design) => (
            <DesignCard key={design.fileId} design={design} now={now} onOpen={() => setParameter('design', design.fileId)} />
          ))}
        </Grid>
      )}
      <SourceTags sourceIds={['designo']} />
      {openDesign && <DesignDrawer address={overview.address} design={openDesign} now={now} onClose={() => setParameter('design', null)} />}
    </>
  )
}

/** The Designs page: every design of the connected Designo server, or the way to connect one. */
export const DesignsView = () => {
  const { overview, errorMessage, connect, disconnect } = useDesigns()
  const { notifyError, notifySuccess } = useToast()
  const [searchParams] = useSearchParams()
  const connectErrorMessage = connectErrorMessages[searchParams.get('connect-error') ?? '']

  const disconnectAndSay = (): void => {
    disconnect()
      .then((isRevoked) =>
        isRevoked
          ? notifySuccess('Designo is disconnected')
          : notifyError('Dashi forgot its sign-in, but Designo could not be told. End it there under Connected agents.'),
      )
      .catch(notifyError)
  }

  return (
    <Flex direction="column" gap="5">
      {connectErrorMessage !== undefined && overview?.state !== 'connected' && (
        <Callout.Root color="red" variant="surface">
          <Callout.Text>{connectErrorMessage}</Callout.Text>
        </Callout.Root>
      )}
      {errorMessage && (
        <Callout.Root color="red" variant="surface">
          <Callout.Text>{errorMessage}</Callout.Text>
        </Callout.Root>
      )}
      {overview === null && errorMessage === null && <Skeleton height="240px" />}
      {overview?.state === 'vault-locked' && (
        <Callout.Root color="amber" variant="surface">
          <Callout.Text>
            The vault is locked, and the Designo sign-in is kept in it.{' '}
            <Link asChild>
              <RouterLink to="/credentials">Unlock it under Credentials</RouterLink>
            </Link>
            .
          </Callout.Text>
        </Callout.Root>
      )}
      {(overview?.state === 'disconnected' || overview?.state === 'signed-out') && (
        <ConnectDesignoCard key={overview.state} knownAddress={overview.state === 'signed-out' ? overview.address : null} onConnect={connect} />
      )}
      {overview?.state === 'connected' && <ConnectedDesigns overview={overview} onDisconnect={disconnectAndSay} />}
    </Flex>
  )
}
