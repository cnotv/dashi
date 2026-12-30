import type { DesignDetails, DesignSummary } from '@dashi/contracts'

export const demoDesignoAddress = 'https://designo.example.com'

interface SampleDesign {
  fileId: string
  name: string
  hoursAgo: number
  colors: [paper: string, ink: string, accent: string]
  pageNames: string[]
  comments: { author: string; text: string; hoursAgo: number }[]
}

const sampleDesigns: SampleDesign[] = [
  {
    fileId: 'file-lobby',
    name: 'Games: lobby redesign',
    hoursAgo: 2,
    colors: ['#fff6ea', '#3b2f63', '#e4785a'],
    pageNames: ['Lobby, desktop', 'Lobby, phone', 'Components'],
    comments: [
      { author: 'Ada', text: 'The Join button reads as disabled next to the avatars.', hoursAgo: 1 },
      { author: 'Claude (agent)', text: 'Phone version added on page 2. The room code wraps below 360 pixels, is that fine?', hoursAgo: 2 },
    ],
  },
  { fileId: 'file-editor', name: 'Music editor: node proposals', hoursAgo: 7, colors: ['#10231f', '#d7efe5', '#43c59e'], pageNames: ['Audit', 'Proposal A', 'Proposal B'], comments: [] },
  {
    fileId: 'file-garden',
    name: 'Garden landing page',
    hoursAgo: 28,
    colors: ['#eef5e6', '#24402b', '#d9a441'],
    pageNames: ['Landing page'],
    comments: [{ author: 'Ada', text: 'Try the headline on one line.', hoursAgo: 25 }],
  },
  { fileId: 'file-tags', name: 'Gift tags, A4', hoursAgo: 190, colors: ['#fdeef0', '#6b2737', '#c94f6d'], pageNames: ['Front', 'Back'], comments: [] },
]

const isoTimeBefore = (now: number, hours: number): string => new Date(now - hours * 60 * 60_000).toISOString()

/**
 * The designs demo mode lists.
 * @param now The time their ages count from.
 * @returns The designs, newest first.
 */
export const sampleDesignSummaries = (now: number): DesignSummary[] =>
  sampleDesigns.map(({ fileId, name, hoursAgo, comments }) => ({
    fileId,
    name,
    updatedAt: isoTimeBefore(now, hoursAgo),
    openCommentCount: comments.length,
  }))

/**
 * The pages and open comments of a demo design.
 * @param fileId The design.
 * @param now The time the comments' ages count from.
 * @returns Its details, or null for a design the demo does not have.
 */
export const sampleDesignDetails = (fileId: string, now: number): DesignDetails | null => {
  const design = sampleDesigns.find((candidate) => candidate.fileId === fileId)
  return design === undefined
    ? null
    : {
        pages: design.pageNames.map((name, index) => ({ pageId: `page-${index}`, name })),
        comments: design.comments.map(({ author, text, hoursAgo }, index) => ({
          commentId: `${fileId}-comment-${index}`,
          author,
          text,
          createdAt: isoTimeBefore(now, hoursAgo),
        })),
      }
}

/**
 * Draws a stand-in picture of a demo design's page, so the demo needs no image files.
 * @param fileId The design.
 * @param pageId The page; the first when left out.
 * @returns The picture as a data address.
 */
export const sampleDesignPictureUrl = (fileId: string, pageId = 'page-0'): string => {
  const [paper, ink, accent] = sampleDesigns.find((design) => design.fileId === fileId)?.colors ?? ['#ffffff', '#222222', '#888888']
  const columns = [0, 1, 2]
    .map((column) => `<rect x="${60 + column * 370}" y="330" width="340" height="400" rx="24" fill="${pageId === `page-${column}` ? accent : ink}" opacity="${0.9 - column * 0.2}"/>`)
    .join('')
  const drawing = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 800"><rect width="1200" height="800" fill="${paper}"/><rect x="60" y="80" width="520" height="56" rx="12" fill="${ink}"/><rect x="60" y="168" width="760" height="22" rx="11" fill="${ink}" opacity=".45"/><rect x="60" y="232" width="190" height="56" rx="28" fill="${accent}"/>${columns}</svg>`
  return `data:image/svg+xml,${encodeURIComponent(drawing)}`
}
