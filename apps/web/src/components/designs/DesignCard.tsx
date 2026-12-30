import { Badge, Card, Flex, Text } from '@radix-ui/themes'
import type { DesignSummary } from '@dashi/contracts'
import { dashboardApi } from '@/lib/api'
import { openCommentsLabel } from '@/lib/designs'
import { formatTimeAgo } from '@/lib/presentation'
import { DesignPicture } from './DesignPicture'

interface DesignCardProps {
  design: DesignSummary
  now: number
  onOpen: () => void
}

/** One design in the grid: its first page, name, last change and open comments. */
export const DesignCard = ({ design, now, onOpen }: DesignCardProps) => (
  <Card asChild size="2" className="design-card">
    <button type="button" onClick={onOpen}>
      <Flex direction="column" gap="3">
        <DesignPicture pictureUrl={dashboardApi.designPictureUrl({ design, size: 'card' })} description="" />
        <Flex direction="column" gap="1">
          <Text size="2" weight="medium" className="design-name">
            {design.name}
          </Text>
          <Flex gap="2" align="center" justify="between" wrap="wrap">
            <Text size="1" color="gray">
              Changed {formatTimeAgo(design.updatedAt, now)}
            </Text>
            {design.openCommentCount !== 0 && (
              <Badge color={design.openCommentCount === null ? 'gray' : 'amber'} variant="soft" radius="full">
                {openCommentsLabel(design.openCommentCount)}
              </Badge>
            )}
          </Flex>
        </Flex>
      </Flex>
    </button>
  </Card>
)
