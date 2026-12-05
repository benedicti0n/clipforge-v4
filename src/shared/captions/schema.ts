import { z } from 'zod'

export const CAPTION_PLATFORMS = ['youtube', 'instagram', 'tiktok', 'linkedin', 'x'] as const
export const CaptionPlatformSchema = z.enum(CAPTION_PLATFORMS)
export type CaptionPlatform = z.infer<typeof CaptionPlatformSchema>

export const CAPTION_TONES = ['casual', 'professional', 'bold', 'educational', 'funny'] as const
export const CaptionToneSchema = z.enum(CAPTION_TONES)
export type CaptionTone = z.infer<typeof CaptionToneSchema>

export const CAPTION_EMOJIS = ['none', 'light'] as const
export const CaptionEmojiSchema = z.enum(CAPTION_EMOJIS)
export type CaptionEmoji = z.infer<typeof CaptionEmojiSchema>

export const YouTubeCaptionsSchema = z.object({
  title: z.string(),
  description: z.string()
})
export const HashtagCaptionsSchema = z.object({
  caption: z.string(),
  hashtags: z.array(z.string())
})
export const PostCaptionsSchema = z.object({ post: z.string() })

export const CaptionsPlatformsSchema = z.object({
  youtube: YouTubeCaptionsSchema.optional(),
  instagram: HashtagCaptionsSchema.optional(),
  tiktok: HashtagCaptionsSchema.optional(),
  linkedin: PostCaptionsSchema.optional(),
  x: PostCaptionsSchema.optional()
})
export type CaptionsPlatforms = z.infer<typeof CaptionsPlatformsSchema>

export const CaptionsOptionsSchema = z.object({
  platforms: z.array(CaptionPlatformSchema),
  tone: CaptionToneSchema,
  hashtagCount: z.number().int().min(0).max(10),
  cta: z.boolean(),
  emojis: CaptionEmojiSchema,
  language: z.string().min(1),
  extraInstructions: z.string()
})
export type CaptionsOptions = z.infer<typeof CaptionsOptionsSchema>

export const CaptionsUsageSchema = z.object({
  promptTokens: z.number().int().nullable(),
  completionTokens: z.number().int().nullable(),
  costUsd: z.number().nullable()
})

export const CaptionsRequestUsageSchema = z.object({
  at: z.string(),
  model: z.string(),
  provider: z.string().nullable().default(null),
  promptTokens: z.number().int().nullable(),
  completionTokens: z.number().int().nullable(),
  costUsd: z.number().nullable()
})

export const CaptionsRecordSchema = z.object({
  clipId: z.string(),
  current: CaptionsPlatformsSchema,
  options: CaptionsOptionsSchema,
  model: z.string(),
  structuredOutput: z.boolean().default(false),
  reasoningEffort: z.enum(['none', 'minimal', 'low', 'medium', 'high']).nullable().default(null),
  provider: z.string().nullable().default(null),
  usage: CaptionsUsageSchema,
  requests: z.array(CaptionsRequestUsageSchema).default([]),
  costUsd: z.number().nullable(),
  warnings: z.array(z.string()),
  history: z.array(
    z.object({ at: z.string(), captions: CaptionsPlatformsSchema, reason: z.string() })
  ),
  updatedAt: z.string()
})
export type CaptionsRecord = z.infer<typeof CaptionsRecordSchema>

export const CaptionsClipStateSchema = z.object({
  clipId: z.string(),
  topic: z.string(),
  durationMs: z.number().int().nonnegative(),
  exported: z.boolean(),
  exportFile: z.string().nullable(),
  thumbnailPath: z.string().nullable(),
  record: CaptionsRecordSchema.nullable()
})
export type CaptionsClipState = z.infer<typeof CaptionsClipStateSchema>

export const CaptionsStateSchema = z.object({
  clips: z.array(CaptionsClipStateSchema),
  defaults: CaptionsOptionsSchema
})
export type CaptionsState = z.infer<typeof CaptionsStateSchema>

export const CaptionsGenerateResultSchema = z.object({
  jobId: z.string(),
  clipId: z.string()
})

export const CaptionsEstimateSchema = z.object({
  model: z.string(),
  inputTokens: z.number().int(),
  outputTokens: z.number().int(),
  estimatedCostUsd: z.number().nullable(),
  maxCostPerRequestUsd: z.number()
})
export type CaptionsEstimate = z.infer<typeof CaptionsEstimateSchema>
