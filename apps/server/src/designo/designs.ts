import type { z } from 'zod'
import { commentListSchema, fileListSchema, pageListSchema, pageTreeSchema } from './schema.ts'
import type { DesignReader, DesignoAnswer, DesignoToolCaller, ToolContent } from './types.ts'

const parallelRequestCount = 4
// Designo's own limits for a picture's scale, and a size that keeps a very tall page from
// becoming a picture too large to draw.
const minimumScale = 0.1
const maximumScale = 4
const maximumPicturePixels = 16_000_000

type TaskRunner = <Result>(task: () => Promise<Result>) => Promise<Result>

// A page of previews asks for all of them at once, and Designo draws each in its own process.
const createTaskRunner = (laneCount: number): TaskRunner => {
  const lanes: Promise<unknown>[] = Array.from({ length: laneCount }, () => Promise.resolve())
  const position = { next: 0 }
  return (task) => {
    const laneIndex = position.next
    position.next = (laneIndex + 1) % laneCount
    const running = (lanes[laneIndex] ?? Promise.resolve()).then(task)
    lanes[laneIndex] = running.catch(() => undefined)
    return running
  }
}

const parseJson = (text: string): unknown => {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

const readAnswer = <Value>(answer: DesignoAnswer<ToolContent[]>, schema: z.ZodType<Value>): DesignoAnswer<Value> => {
  if (answer.state === 'signed-out') return answer
  const parsedValue = schema.safeParse(parseJson(answer.value[0]?.text ?? ''))
  if (!parsedValue.success) throw new Error('Designo sent an answer Dashi cannot read')
  return { state: 'answered', value: parsedValue.data }
}

/**
 * Chooses the scale that draws a page about as wide as asked.
 * @param tree The page and the nodes directly on it.
 * @param pictureWidth The width wanted, in pixels.
 * @returns The scale, or null for a page with nothing to draw.
 */
export const pictureScaleFor = (tree: z.infer<typeof pageTreeSchema>, pictureWidth: number): number | null => {
  const nodes = tree.children.map((child) => child.node).filter((node) => node.visible && node.width > 0 && node.height > 0)
  if (nodes.length === 0) return null
  const width = Math.max(...nodes.map((node) => node.x + node.width)) - Math.min(...nodes.map((node) => node.x))
  const height = Math.max(...nodes.map((node) => node.y + node.height)) - Math.min(...nodes.map((node) => node.y))
  const scale = Math.min(pictureWidth / width, Math.sqrt(maximumPicturePixels / (width * height)))
  return Math.min(maximumScale, Math.max(minimumScale, scale))
}

/**
 * Reads designs, their comments and their pictures from the connected Designo server.
 * @param callTool Calls one of the server's tools.
 * @returns The reader.
 */
export const createDesignReader = (callTool: DesignoToolCaller): DesignReader => {
  const runTask = createTaskRunner(parallelRequestCount)
  // Commenting saves the design, so a count holds until the design's save time moves.
  const countCache = new Map<string, { updatedAt: number; openCommentCount: number }>()

  const readComments = async (fileId: string) => readAnswer(await callTool('get_comments', { fileId }), commentListSchema)

  const countOpenComments = async (fileId: string, updatedAt: number): Promise<number | null> => {
    const cachedCount = countCache.get(fileId)
    if (cachedCount?.updatedAt === updatedAt) return cachedCount.openCommentCount
    // One design whose comments cannot be read should not hide the others.
    const answer = await runTask(() => readComments(fileId)).catch(() => null)
    if (answer?.state !== 'answered') return null
    const openCommentCount = answer.value.comments.length
    countCache.set(fileId, { updatedAt, openCommentCount })
    return openCommentCount
  }

  return {
    listDesigns: async () => {
      const files = readAnswer(await callTool('list_files', {}), fileListSchema)
      if (files.state === 'signed-out') return files
      const newestFirst = files.value.toSorted((first, second) => second.updatedAt - first.updatedAt)
      const designs = newestFirst.map(async (file) => ({
        fileId: file.id,
        name: file.name,
        updatedAt: new Date(file.updatedAt).toISOString(),
        openCommentCount: await countOpenComments(file.id, file.updatedAt),
      }))
      return { state: 'answered', value: await Promise.all(designs) }
    },
    readDetails: async (fileId) => {
      const [pages, comments] = await Promise.all([
        callTool('list_pages', { fileId }).then((answer) => readAnswer(answer, pageListSchema)),
        readComments(fileId),
      ])
      if (pages.state === 'signed-out' || comments.state === 'signed-out') return { state: 'signed-out' }
      return {
        state: 'answered',
        value: {
          pages: pages.value,
          comments: comments.value.comments.map(({ id, text, author, createdAt }) => ({ commentId: id, text, author, createdAt })),
        },
      }
    },
    drawPicture: ({ fileId, pageId, width }) =>
      runTask(async () => {
        const page = { fileId, ...(pageId === undefined ? {} : { nodeId: pageId }) }
        const tree = readAnswer(await callTool('get_document_tree', { ...page, depth: 1 }), pageTreeSchema)
        if (tree.state === 'signed-out') return tree
        const scale = pictureScaleFor(tree.value, width)
        if (scale === null) return { state: 'answered', value: null }
        const answer = await callTool('get_screenshot', { ...page, scale })
        if (answer.state === 'signed-out') return answer
        const picture = answer.value.find((content) => content.mimeType === 'image/png')?.data
        if (picture === undefined) throw new Error('Designo sent no picture')
        return { state: 'answered', value: Uint8Array.from(Buffer.from(picture, 'base64')) }
      }),
    forgetCounts: () => countCache.clear(),
  }
}
