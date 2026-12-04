import { z } from 'zod'

export const SecretNameSchema = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[\w .-]+$/, 'Use letters, numbers, spaces, dots, dashes or underscores')

export const SecretSummarySchema = z.object({
  name: z.string(),
  last4: z.string(),
  active: z.boolean()
})

export const SecretAddInputSchema = z.object({
  name: SecretNameSchema,
  value: z.string().min(1)
})

export const SecretNameInputSchema = z.object({
  name: z.string().min(1)
})

export const SecretSetActiveInputSchema = z.object({
  name: z.string().min(1).nullable()
})

export type SecretSummary = z.infer<typeof SecretSummarySchema>
