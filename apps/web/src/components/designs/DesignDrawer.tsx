import { Cross2Icon, ExternalLinkIcon } from '@radix-ui/react-icons'
import { Button, Callout, Card, Dialog, Flex, Heading, IconButton, Link, Skeleton, Text } from '@radix-ui/themes'
import type { DesignSummary } from '@dashi/contracts'
import { usePolledResource } from '@/hooks/usePolledResource'
import { dashboardApi } from '@/lib/api'
import { designoLink } from '@/lib/designs'
import { formatTimeAgo } from '@/lib/presentation'
import { DesignPicture } from './DesignPicture'

interface DesignDrawerProps {
  address: string
  design: DesignSummary
  now: number
  onClose: () => void
}

const DesignDrawerBody = ({ address, design, now }: Omit<DesignDrawerProps, 'onClose'>) => {
  const { resource: details, errorMessage } = usePolledResource(
    `${design.fileId}@${design.updatedAt}`,
    () => dashboardApi.readDesignDetails(design.fileId),
    null,
  )

  if (errorMessage !== null) {
    return (
      <Callout.Root color="red" variant="surface">
        <Callout.Text>{errorMessage}</Callout.Text>
      </Callout.Root>
    )
  }
  if (details === null) {
    return (
      <Flex direction="column" gap="3">
        <Skeleton height="48px" />
        <Skeleton height="320px" />
      </Flex>
    )
  }

  return (
    <Flex direction="column" gap="5">
      <Flex direction="column" gap="2" asChild>
        <section aria-label="Open comments">
          <Heading as="h3" size="3">
            Open comments
          </Heading>
          {details.comments.length === 0 && (
            <Text size="2" color="gray">
              None.
            </Text>
          )}
          {details.comments.map((comment) => (
            <Card key={comment.commentId} size="1">
              <Text as="div" size="1" color="gray" mb="1">
                {comment.author}, {formatTimeAgo(comment.createdAt, now)}
              </Text>
              <Text as="p" size="2" className="design-comment-text">
                {comment.text}
              </Text>
            </Card>
          ))}
        </section>
      </Flex>
      <Flex direction="column" gap="4" asChild>
        <section aria-label="Pages">
          <Heading as="h3" size="3">
            {details.pages.length === 1 ? '1 page' : `${details.pages.length} pages`}
          </Heading>
          {details.pages.map((page) => (
            <Flex key={page.pageId} direction="column" gap="2">
              <Link href={designoLink(address, design.fileId, page.pageId)} target="_blank" rel="noopener noreferrer" size="2">
                {page.name} <ExternalLinkIcon />
              </Link>
              <DesignPicture pictureUrl={dashboardApi.designPictureUrl({ design, size: 'page', pageId: page.pageId })} description={page.name} />
            </Flex>
          ))}
        </section>
      </Flex>
    </Flex>
  )
}

/** A design in a drawer from the side: its open comments, then every page as a picture. */
export const DesignDrawer = ({ address, design, now, onClose }: DesignDrawerProps) => (
  <Dialog.Root open onOpenChange={(isOpen) => !isOpen && onClose()}>
    <Dialog.Content className="side-drawer" aria-describedby={undefined}>
      <Flex justify="between" align="start" gap="3" mb="4">
        <Dialog.Title size="4" mb="0">
          {design.name}
        </Dialog.Title>
        <Flex gap="3" align="center" flexShrink="0">
          <Button asChild size="1" variant="soft">
            <a href={designoLink(address, design.fileId)} target="_blank" rel="noopener noreferrer">
              Open in Designo <ExternalLinkIcon />
            </a>
          </Button>
          <Dialog.Close>
            <IconButton variant="ghost" color="gray" aria-label="Close">
              <Cross2Icon />
            </IconButton>
          </Dialog.Close>
        </Flex>
      </Flex>
      <DesignDrawerBody address={address} design={design} now={now} />
    </Dialog.Content>
  </Dialog.Root>
)
