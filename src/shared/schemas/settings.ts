import { z } from 'zod'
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
  defaultCaptionPresetId: z.string().min(1).default('bold-pop'),
  defaultWatermarkProfileId: z.string().nullable().default(null),
  renderConcurrency: z.number().int().min(1).max(8).default(6)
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
  defaultCaptionPresetId: z.string().min(1).optional(),
  defaultWatermarkProfileId: z.string().nullable().optional(),
  renderConcurrency: z.number().int().min(1).max(8).optional()
})

export type Settings = z.infer<typeof SettingsSchema>
export type SettingsPatch = z.infer<typeof SettingsPatchSchema>
