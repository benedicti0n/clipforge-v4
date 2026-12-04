import { z } from 'zod'

export const DoctorStatusSchema = z.enum(['ok', 'missing', 'warning'])

export const DoctorCheckSchema = z.object({
  id: z.string(),
  label: z.string(),
  status: DoctorStatusSchema,
  version: z.string().nullable(),
  detail: z.string().nullable(),
  fixCommand: z.string().nullable()
})

export const DoctorReportSchema = z.object({
  checkedAt: z.string(),
  platform: z.string(),
  arch: z.string(),
  freeDiskBytes: z.number().nullable(),
  checks: z.array(DoctorCheckSchema)
})

export type DoctorStatus = z.infer<typeof DoctorStatusSchema>
export type DoctorCheck = z.infer<typeof DoctorCheckSchema>
export type DoctorReport = z.infer<typeof DoctorReportSchema>
