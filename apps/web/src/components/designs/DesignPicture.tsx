import { Text } from '@radix-ui/themes'
import { useState } from 'react'

interface DesignPictureProps {
  pictureUrl: string
  description: string
}

/** A picture of a design's page, loaded once it scrolls near, or a note when there is none. */
export const DesignPicture = ({ pictureUrl, description }: DesignPictureProps) => {
  // Kept by address, so a design saved again gets another try.
  const [failedUrl, setFailedUrl] = useState<string | null>(null)
  return (
    <span className="design-picture">
      {failedUrl === pictureUrl ? (
        <Text size="1" color="gray">
          No picture
        </Text>
      ) : (
        <img src={pictureUrl} alt={description} loading="lazy" onError={() => setFailedUrl(pictureUrl)} />
      )}
    </span>
  )
}
