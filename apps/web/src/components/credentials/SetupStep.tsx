import { Badge, Flex } from '@radix-ui/themes'
import type { ReactNode } from 'react'

/** One numbered step of a setup guide. */
export const SetupStep = ({ stepNumber, children }: { stepNumber: number; children: ReactNode }) => (
  <Flex gap="3" align="start">
    <Badge radius="full" variant="soft" size="2">
      {stepNumber}
    </Badge>
    <Flex direction="column" gap="2" flexGrow="1" minWidth="0">
      {children}
    </Flex>
  </Flex>
)
