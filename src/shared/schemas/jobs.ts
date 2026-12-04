import { z } from 'zod'

export const JobStatusSchema = z.enum(['queued', 'running', 'done', 'failed', 'cancelled'])
export type JobStatus = z.infer<typeof JobStatusSchema>

export const JobErrorSchema = z.object({
  code: z.string(),
  message: z.string()
})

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
  logs: z.array(z.string()),
  error: JobErrorSchema.nullable(),
  createdAt: z.string(),
  updatedAt: z.string()
})

export type JobEvent = z.infer<typeof JobEventSchema>
export type JobSnapshot = z.infer<typeof JobSnapshotSchema>
