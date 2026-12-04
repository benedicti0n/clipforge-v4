import { z } from 'zod'

export const WHISPER_CPP_VERSION = '1.9.6'
export const WHISPER_INSTALL_MARGIN_BYTES = 500 * 1024 ** 2

export const WHISPER_MODEL_IDS = [
  'tiny',
  'base',
  'small',
  'medium',
  'large-v2',
  'large-v3'
] as const

export const WhisperModelSchema = z.enum(WHISPER_MODEL_IDS)
export type WhisperModel = z.infer<typeof WhisperModelSchema>

export const WHISPER_MODELS = [
  {
    id: 'tiny',
    label: 'Tiny',
    sizeBytes: 77_691_713,
    sizeLabel: '75 MB',
    description: 'Fastest, least accurate'
  },
  {
    id: 'base',
    label: 'Base',
    sizeBytes: 147_951_465,
    sizeLabel: '142 MB',
    description: 'Fast & light'
  },
  {
    id: 'small',
    label: 'Small',
    sizeBytes: 487_601_967,
    sizeLabel: '466 MB',
    description: 'Balanced speed/accuracy',
    recommended: true
  },
  {
    id: 'medium',
    label: 'Medium',
    sizeBytes: 1_533_763_059,
    sizeLabel: '1.5 GB',
    description: 'High accuracy, slower'
  },
  {
    id: 'large-v2',
    label: 'Large-V2',
    sizeBytes: 3_094_623_691,
    sizeLabel: '2.9 GB',
    description: 'Large v2 (better accuracy)'
  },
  {
    id: 'large-v3',
    label: 'Large-V3',
    sizeBytes: 3_095_033_483,
    sizeLabel: '2.9 GB',
    description: 'Large v3 (best accuracy)'
  }
] as const satisfies ReadonlyArray<{
  id: WhisperModel
  label: string
  sizeBytes: number
  sizeLabel: string
  description: string
  recommended?: boolean
}>

export const WHISPER_LANGUAGE_CODES = [
  'auto',
  'en',
  'hi',
  'bn',
  'es',
  'pt',
  'fr',
  'de',
  'ja',
  'ko',
  'zh',
  'ar',
  'ru',
  'it'
] as const

export type WhisperLanguage = (typeof WHISPER_LANGUAGE_CODES)[number]
export const WhisperLanguageSchema = z.enum(WHISPER_LANGUAGE_CODES)

export const WHISPER_LANGUAGES = [
  { code: 'auto', label: 'Auto (detect)' },
  { code: 'en', label: 'English' },
  { code: 'hi', label: 'Hindi' },
  { code: 'bn', label: 'Bengali' },
  { code: 'es', label: 'Spanish' },
  { code: 'pt', label: 'Portuguese' },
  { code: 'fr', label: 'French' },
  { code: 'de', label: 'German' },
  { code: 'ja', label: 'Japanese' },
  { code: 'ko', label: 'Korean' },
  { code: 'zh', label: 'Chinese' },
  { code: 'ar', label: 'Arabic' },
  { code: 'ru', label: 'Russian' },
  { code: 'it', label: 'Italian' }
] as const satisfies ReadonlyArray<{ code: WhisperLanguage; label: string }>

export const WordSchema = z.object({
  text: z.string(),
  startMs: z.number(),
  endMs: z.number(),
  confidence: z.number().nullable()
})

export interface Word {
  text: string
  startMs: number
  endMs: number
  confidence: number | null
}

export const SegmentSchema = z.object({
  index: z.number().int().nonnegative(),
  startMs: z.number().nonnegative(),
  endMs: z.number().nonnegative(),
  text: z.string()
})

export type Segment = z.infer<typeof SegmentSchema>

export const WhisperModelInfoSchema = z.object({
  id: WhisperModelSchema,
  label: z.string(),
  description: z.string(),
  sizeBytes: z.number(),
  sizeLabel: z.string(),
  cached: z.boolean(),
  path: z.string().nullable(),
  recommended: z.boolean()
})

export const WhisperEngineStatusSchema = z.object({
  installed: z.boolean(),
  whisperPath: z.string(),
  executablePath: z.string(),
  modelsFolder: z.string(),
  version: z.string(),
  building: z.boolean()
})

export const WhisperStateSchema = z.object({
  engine: WhisperEngineStatusSchema,
  models: z.array(WhisperModelInfoSchema)
})

export const TranscriptionOutputSchema = z.object({
  origin: z.enum(['whisper', 'uploaded-srt']).nullable(),
  approximate: z.boolean(),
  wordsCount: z.number().int().nonnegative(),
  segments: z.array(SegmentSchema),
  metalLine: z.string().nullable(),
  elapsedMs: z.number().nullable(),
  realtimeFactor: z.number().nullable()
})

export type WhisperModelInfo = z.infer<typeof WhisperModelInfoSchema>
export type WhisperEngineStatus = z.infer<typeof WhisperEngineStatusSchema>
export type WhisperState = z.infer<typeof WhisperStateSchema>
export type TranscriptionOutput = z.infer<typeof TranscriptionOutputSchema>
