import { z } from 'zod'

export const PromptBucketSchema = z.enum(['short', 'medium', 'long'])
export type PromptBucket = z.infer<typeof PromptBucketSchema>

export const BUCKET_LABELS: Record<PromptBucket, string> = {
  short: 'Short (2–5 min)',
  medium: 'Medium (5–10 min)',
  long: 'Long (10+ min)'
}

export const BUCKET_DEFAULT_MAX_CLIPS: Record<PromptBucket, number> = {
  short: 10,
  medium: 8,
  long: 5
}

/** The fixed nine-key clips JSON contract. Output must match this exactly. */
export const ClipContractSchema = z
  .object({
    startTime: z.string(),
    endTime: z.string(),
    totalDuration: z.string(),
    topic: z.string(),
    transcriptionPart: z.string(),
    viralityScore: z.number().int(),
    valueScore: z.number().int(),
    contentType: z.string(),
    viewerValue: z.string()
  })
  .strict()

export type ClipContract = z.infer<typeof ClipContractSchema>

/** Tolerant input schema: extra keys are kept for warnings, scores may arrive as strings. */
export const ClipInputSchema = z
  .object({
    startTime: z.string(),
    endTime: z.string(),
    totalDuration: z.string(),
    topic: z.string(),
    transcriptionPart: z.string(),
    viralityScore: z.union([z.number(), z.string()]),
    valueScore: z.union([z.number(), z.string()]),
    contentType: z.string(),
    viewerValue: z.string()
  })
  .passthrough()

export type ClipInput = z.infer<typeof ClipInputSchema>

export const ClipOriginalSchema = z.object({
  startTime: z.string(),
  endTime: z.string(),
  transcriptionPart: z.string()
})

export const ClipsMetaItemSchema = z.object({
  id: z.string(),
  index: z.number().int().nonnegative(),
  selected: z.boolean(),
  warnings: z.array(z.string()),
  original: ClipOriginalSchema
})

export const ClipsMetaFileSchema = z.object({
  runId: z.string().nullable(),
  items: z.array(ClipsMetaItemSchema)
})

export type ClipsMetaItem = z.infer<typeof ClipsMetaItemSchema>
export type ClipsMetaFile = z.infer<typeof ClipsMetaFileSchema>

export const ClipsRunSummarySchema = z.object({
  id: z.string(),
  createdAt: z.string(),
  model: z.string(),
  modelName: z.string(),
  promptId: z.string(),
  promptName: z.string(),
  promptVersion: z.number(),
  bucket: PromptBucketSchema,
  origin: z.enum(['openrouter', 'uploaded']),
  costUsd: z.number().nullable(),
  durationMs: z.number(),
  clipCount: z.number().int(),
  finishReason: z.string().nullable()
})

export type ClipsRunSummary = z.infer<typeof ClipsRunSummarySchema>

export const ClipsRunSchema = ClipsRunSummarySchema.extend({
  projectId: z.string(),
  maxClips: z.number().int(),
  maxTokens: z.number().int().default(16_000),
  reasoningEffort: z.enum(['none', 'minimal', 'low', 'medium', 'high']).nullable().default(null),
  provider: z.string().nullable().default(null),
  requestChars: z.number().int(),
  estimatedInputTokens: z.number().int(),
  estimatedCostUsd: z.number().nullable(),
  actualPromptTokens: z.number().int().nullable(),
  completionTokens: z.number().int().nullable(),
  rawResponse: z.string(),
  reasoning: z.string(),
  messages: z.array(
    z.object({ role: z.enum(['system', 'user', 'assistant']), content: z.string() })
  ),
  clips: z.array(ClipContractSchema),
  metaItems: z.array(ClipsMetaItemSchema),
  parseError: z.string().nullable(),
  warnings: z.array(z.string())
})

export type ClipsRun = z.infer<typeof ClipsRunSchema>

export const ClipsStateSchema = z.object({
  clips: z.array(ClipContractSchema),
  meta: ClipsMetaFileSchema,
  runId: z.string().nullable(),
  run: ClipsRunSchema.nullable(),
  runs: z.array(ClipsRunSummarySchema)
})

export type ClipsState = z.infer<typeof ClipsStateSchema>

export const ClipsEstimateSchema = z.object({
  requestChars: z.number().int(),
  inputTokens: z.number().int(),
  outputTokens: z.number().int(),
  estimatedCostUsd: z.number().nullable(),
  contextLength: z.number().int(),
  warning: z.string().nullable()
})

export type ClipsEstimate = z.infer<typeof ClipsEstimateSchema>

export const PromptSummarySchema = z.object({
  id: z.string(),
  name: z.string(),
  bucket: PromptBucketSchema,
  version: z.number().int(),
  builtin: z.boolean(),
  path: z.string().nullable()
})

export type PromptSummary = z.infer<typeof PromptSummarySchema>

export const PromptFileSchema = PromptSummarySchema.extend({
  content: z.string()
})

export type PromptFile = z.infer<typeof PromptFileSchema>

export const PromptLibrarySchema = z.object({
  prompts: z.array(PromptSummarySchema),
  contract: z.string()
})

export type PromptLibrary = z.infer<typeof PromptLibrarySchema>

export const OpenRouterReasoningSchema = z
  .object({
    mandatory: z.boolean().default(false),
    defaultEnabled: z.boolean().nullable().default(null),
    defaultEffort: z.string().nullable().default(null),
    supportedEfforts: z.array(z.string()).default([])
  })
  .nullable()
  .default(null)

export type OpenRouterReasoning = z.infer<typeof OpenRouterReasoningSchema>

export const OpenRouterModelInfoSchema = z.object({
  id: z.string(),
  name: z.string(),
  contextLength: z.number().int(),
  maxCompletionTokens: z.number().int().nullable(),
  promptPricePerMillion: z.number().nullable(),
  completionPricePerMillion: z.number().nullable(),
  supportsJsonMode: z.boolean(),
  supportedParameters: z.array(z.string()).default([]),
  reasoning: OpenRouterReasoningSchema
})

export type OpenRouterModelInfo = z.infer<typeof OpenRouterModelInfoSchema>

export const OpenRouterModelsSchema = z.object({
  schemaVersion: z.literal(3).default(3),
  models: z.array(OpenRouterModelInfoSchema),
  fetchedAt: z.string(),
  fromCache: z.boolean()
})

export type OpenRouterModels = z.infer<typeof OpenRouterModelsSchema>

export const KeyTestResultSchema = z.object({
  ok: z.boolean(),
  label: z.string().nullable(),
  usageUsd: z.number().nullable(),
  limitUsd: z.number().nullable(),
  remainingUsd: z.number().nullable(),
  isFreeTier: z.boolean().nullable()
})

export type KeyTestResult = z.infer<typeof KeyTestResultSchema>

export const ClipsStreamEventSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('delta'),
    runId: z.string(),
    text: z.string(),
    reasoning: z.boolean()
  }),
  z.object({
    kind: z.literal('usage'),
    runId: z.string(),
    promptTokens: z.number().int().nullable(),
    completionTokens: z.number().int().nullable(),
    costUsd: z.number().nullable()
  }),
  z.object({
    kind: z.literal('finish'),
    runId: z.string(),
    finishReason: z.string().nullable()
  })
])

export type ClipsStreamEvent = z.infer<typeof ClipsStreamEventSchema>

export const ClipsEditPatchSchema = z.object({
  startTime: z.string(),
  endTime: z.string(),
  topic: z.string(),
  contentType: z.string(),
  viewerValue: z.string(),
  viralityScore: z.number(),
  valueScore: z.number()
})

export type ClipsEditPatch = z.infer<typeof ClipsEditPatchSchema>
