import { z } from 'zod'
import { CAPTION_EMOJIS, CAPTION_PLATFORMS, CAPTION_TONES } from '../captions/schema'
import {
  DEFAULT_CAPTIONS_MAX_TOKENS,
  DEFAULT_CLIPS_MAX_TOKENS,
  DEFAULT_MAX_COST_PER_REQUEST_USD,
  DEFAULT_MAX_PROMPT_PRICE_PER_M
} from '../openrouter/budget'
import { WhisperModelSchema } from './transcription'

export const SETTINGS_SCHEMA_VERSION = 1

export const ThemeSchema = z.enum(['dark', 'light'])
export type Theme = z.infer<typeof ThemeSchema>

export const UploadModeSchema = z.enum(['copy', 'reference'])
export type UploadMode = z.infer<typeof UploadModeSchema>

export const SettingsSchema = z.object({
  schemaVersion: z.literal(SETTINGS_SCHEMA_VERSION).default(SETTINGS_SCHEMA_VERSION),
  workspaceDir: z.string().min(1),
  outputDir: z.string().min(1),
  uploadMode: UploadModeSchema.default('copy'),
  cutPaddingSec: z.number().min(0).max(30).default(0),
  theme: ThemeSchema.default('dark'),
  lastProjectId: z.string().min(1).nullable().default(null),
  whisperModel: WhisperModelSchema.default('base'),
  keepAudio: z.boolean().default(false),
  openrouterModel: z.string().nullable().default(null),
  favoriteOpenRouterModels: z.array(z.string()).default([]),
  maxCostPerRequestUsd: z.number().min(0).max(100).default(DEFAULT_MAX_COST_PER_REQUEST_USD),
  maxPromptPricePerM: z.number().min(0).max(1000).default(DEFAULT_MAX_PROMPT_PRICE_PER_M),
  clipsMaxTokens: z.number().int().min(256).max(200_000).default(DEFAULT_CLIPS_MAX_TOKENS),
  captionsMaxTokens: z.number().int().min(256).max(100_000).default(DEFAULT_CAPTIONS_MAX_TOKENS),
  defaultCaptionPresetId: z.string().min(1).default('default'),
  defaultWatermarkProfileId: z.string().nullable().default(null),
  renderConcurrency: z.number().int().min(1).max(8).default(6),
  exportQuality: z.enum(['standard', 'high']).default('standard'),
  captionsModel: z.string().nullable().default(null),
  captionPlatforms: z.array(z.enum(CAPTION_PLATFORMS)).default([...CAPTION_PLATFORMS]),
  captionTone: z.enum(CAPTION_TONES).default('educational'),
  captionHashtagCount: z.number().int().min(0).max(10).default(0),
  captionCta: z.boolean().default(true),
  captionEmojis: z.enum(CAPTION_EMOJIS).default('light'),
  captionLanguage: z.string().min(1).default('auto'),
  captionExtraInstructions: z.string().default('')
})

export const SettingsPatchSchema = z.object({
  workspaceDir: z.string().min(1).optional(),
  outputDir: z.string().min(1).optional(),
  uploadMode: UploadModeSchema.optional(),
  cutPaddingSec: z.number().min(0).max(30).optional(),
  theme: ThemeSchema.optional(),
  lastProjectId: z.string().min(1).nullable().optional(),
  whisperModel: WhisperModelSchema.optional(),
  keepAudio: z.boolean().optional(),
  openrouterModel: z.string().nullable().optional(),
  favoriteOpenRouterModels: z.array(z.string()).optional(),
  maxCostPerRequestUsd: z.number().min(0).max(100).optional(),
  maxPromptPricePerM: z.number().min(0).max(1000).optional(),
  clipsMaxTokens: z.number().int().min(256).max(200_000).optional(),
  captionsMaxTokens: z.number().int().min(256).max(100_000).optional(),
  defaultCaptionPresetId: z.string().min(1).optional(),
  defaultWatermarkProfileId: z.string().nullable().optional(),
  renderConcurrency: z.number().int().min(1).max(8).optional(),
  exportQuality: z.enum(['standard', 'high']).optional(),
  captionsModel: z.string().nullable().optional(),
  captionPlatforms: z.array(z.enum(CAPTION_PLATFORMS)).optional(),
  captionTone: z.enum(CAPTION_TONES).optional(),
  captionHashtagCount: z.number().int().min(0).max(10).optional(),
  captionCta: z.boolean().optional(),
  captionEmojis: z.enum(CAPTION_EMOJIS).optional(),
  captionLanguage: z.string().min(1).optional(),
  captionExtraInstructions: z.string().optional()
})

export type Settings = z.infer<typeof SettingsSchema>
export type SettingsPatch = z.infer<typeof SettingsPatchSchema>
