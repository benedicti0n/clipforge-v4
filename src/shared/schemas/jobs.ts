import { z } from 'zod'

export const JobStatusSchema = z.enum(['queued', 'running', 'done', 'failed', 'cancelled'])
export type JobStatus = z.infer<typeof JobStatusSchema>

export const JobErrorSchema = z.object({
  code: z.string(),
  message: z.string()
})

export const JobProgressDetailSchema = z.object({
  stage: z.enum(['Preparing', 'Bundling', 'Rendering', 'Encoding', 'Done', 'Failed']).optional(),
  renderedFrames: z.number().int().nonnegative().optional(),
  encodedFrames: z.number().int().nonnegative().optional(),
  etaMs: z.number().int().nonnegative().nullable().optional()
})

export type JobProgressDetail = z.infer<typeof JobProgressDetailSchema>

export const JobEventSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('status'),
    jobId: z.string(),
    type: z.string(),
    status: JobStatusSchema,
    error: JobErrorSchema.nullable(),
    at: z.string()
  }),
  z.object({
    kind: z.literal('progress'),
    jobId: z.string(),
    progress: z.number().min(0).max(1),
    detail: JobProgressDetailSchema.optional(),
    at: z.string()
  }),
  z.object({
    kind: z.literal('log'),
    jobId: z.string(),
    line: z.string(),
    at: z.string()
  })
])

export const JobSnapshotSchema = z.object({
  id: z.string(),
  type: z.string(),
  status: JobStatusSchema,
  progress: z.number(),
  detail: JobProgressDetailSchema.optional(),
  logs: z.array(z.string()),
  error: JobErrorSchema.nullable(),
  createdAt: z.string(),
  updatedAt: z.string()
})

export type JobEvent = z.infer<typeof JobEventSchema>
export type JobSnapshot = z.infer<typeof JobSnapshotSchema>
