import type { DesignSummary } from '@dashi/contracts'
import type { DesignFilters } from './types'

/**
 * Keeps the designs a person asked to see.
 * @param designs Every design, in the order shown.
 * @param filters The words to find in the name, and whether only commented designs count.
 * @returns The designs that match.
 */
export const filterDesigns = (designs: DesignSummary[], filters: DesignFilters): DesignSummary[] => {
  const searchedText = filters.search.trim().toLowerCase()
  return designs.filter(
    (design) => design.name.toLowerCase().includes(searchedText) && (!filters.onlyCommented || (design.openCommentCount ?? 0) > 0),
  )
}

/**
 * Builds the address that opens a design in Designo.
 * @param address The Designo server's origin.
 * @param fileId The design.
 * @param pageId The page to open it on, if any.
 * @returns The link.
 */
export const designoLink = (address: string, fileId: string, pageId?: string): string =>
  `${address}/files/${encodeURIComponent(fileId)}${pageId === undefined ? '' : `?page=${encodeURIComponent(pageId)}`}`

/**
 * Says how many comments wait on a design.
 * @param openCommentCount The count, or null when it could not be read.
 * @returns The words shown.
 */
export const openCommentsLabel = (openCommentCount: number | null): string => {
  if (openCommentCount === null) return 'Comments not read'
  return openCommentCount === 1 ? '1 open comment' : `${openCommentCount} open comments`
}

export const connectErrorMessages: Record<string, string> = {
  denied: 'Designo was not connected: the request was denied there.',
  expired: 'The request to connect Designo has expired. Try again.',
  failed: 'Designo did not accept the request to connect. Try again.',
}
