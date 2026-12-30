import { z } from 'zod'

export const authorizationServerSchema = z.object({
  issuer: z.url(),
  authorization_endpoint: z.url(),
  token_endpoint: z.url(),
  registration_endpoint: z.url(),
  revocation_endpoint: z.url(),
})

export const registeredClientSchema = z.object({ client_id: z.string().min(1) })

export const tokenResponseSchema = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1),
  expires_in: z.number().positive(),
})

export const toolContentSchema = z.object({
  type: z.string(),
  text: z.string().optional(),
  data: z.string().optional(),
  mimeType: z.string().optional(),
})

export const toolResponseSchema = z.object({
  result: z.object({ isError: z.boolean().optional(), content: z.array(toolContentSchema) }),
})

export const fileIdSchema = z.string().regex(/^[\w-]{1,64}$/)
export const pageIdSchema = z.string().regex(/^[\w:-]{1,64}$/)

export const fileListSchema = z.array(z.object({ id: fileIdSchema, name: z.string(), updatedAt: z.number() }))

export const pageListSchema = z.array(z.object({ pageId: pageIdSchema, name: z.string() }))

export const commentListSchema = z.object({
  comments: z.array(z.object({ id: z.string(), text: z.string(), author: z.string(), createdAt: z.string() })),
})

export const pageTreeSchema = z.object({
  children: z.array(
    z.object({
      node: z.object({ x: z.number(), y: z.number(), width: z.number(), height: z.number(), visible: z.boolean() }),
    }),
  ),
})
