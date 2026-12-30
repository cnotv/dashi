import { ExternalLinkIcon } from '@radix-ui/react-icons'
import { Button, Card, Flex, Heading, Link, Text, TextField } from '@radix-ui/themes'
import { useState, type FormEvent } from 'react'
import { useToast } from '@/hooks/useToast'

const remoteLoginGuideUrl = 'https://cnotv.github.io/designo/guides/mcp#remote-login'

interface ConnectDesignoCardProps {
  // The server Dashi was connected to, when it has to be connected again.
  knownAddress: string | null
  onConnect: (address: string) => Promise<void>
}

/** Asks for the Designo server's address and leaves for its consent page. */
export const ConnectDesignoCard = ({ knownAddress, onConnect }: ConnectDesignoCardProps) => {
  const { notifyError } = useToast()
  const [address, setAddress] = useState(knownAddress ?? '')
  const [isConnecting, setIsConnecting] = useState(false)

  const submit = (event: FormEvent): void => {
    event.preventDefault()
    setIsConnecting(true)
    onConnect(address).catch((connectError: unknown) => {
      notifyError(connectError)
      setIsConnecting(false)
    })
  }

  return (
    <Card size="3" className="connect-designo-card">
      <form onSubmit={submit}>
        <Flex direction="column" gap="4">
          <Flex direction="column" gap="1">
            <Heading as="h2" size="4">
              {knownAddress === null ? 'Connect Designo' : 'Connect Designo again'}
            </Heading>
            <Text size="2" color="gray">
              {knownAddress === null
                ? 'See your designs, their pages and their open comments here.'
                : 'Designo no longer accepts the sign-in Dashi has.'}{' '}
              You sign in on Designo and allow Dashi there.
            </Text>
          </Flex>
          <label>
            <Text as="div" size="2" weight="medium" mb="1">
              Designo address
            </Text>
            <TextField.Root
              value={address}
              onChange={(event) => setAddress(event.target.value)}
              placeholder="https://designo.example.com"
              inputMode="url"
              autoComplete="url"
              required
            />
          </label>
          <Flex gap="4" align="center" wrap="wrap">
            <Button type="submit" loading={isConnecting}>
              Connect
            </Button>
            <Link href={remoteLoginGuideUrl} target="_blank" rel="noopener noreferrer" size="2">
              What Designo needs <ExternalLinkIcon />
            </Link>
          </Flex>
        </Flex>
      </form>
    </Card>
  )
}
