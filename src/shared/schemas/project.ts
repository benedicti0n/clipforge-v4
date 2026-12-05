import { z } from 'zod'
import { STEP_IDS, STEP_STATUSES } from '../project-steps'
import { WhisperLanguageSchema, WhisperModelSchema } from './transcription'

export const StepStatusSchema = z.enum(STEP_STATUSES)
export const StepIdSchema = z.enum(STEP_IDS)

export const StepStateSchema = z
  .object({
    source: StepStatusSchema,
    transcription: StepStatusSchema,
    clips: StepStatusSchema,
    studio: StepStatusSchema,
    captions: StepStatusSchema,
    export: StepStatusSchema.default('locked')
  })
  .transform((steps) => ({
    ...steps,
    export: steps.export === 'locked' && steps.captions === 'done' ? 'ready' : steps.export
  }))

export const SourceSchema = z.object({
  kind: z.enum(['upload', 'youtube']),
  path: z.string().min(1),
  url: z.string().optional(),
  title: z.string().optional(),
  durationMs: z.number().int().nonnegative(),
  width: z.number().int().nonnegative(),
  height: z.number().int().nonnegative(),
  fps: z.number().nonnegative(),
  sizeBytes: z.number().int().nonnegative().optional(),
  videoCodec: z.string().optional(),
  audioCodec: z.string().optional(),
  bitrate: z.number().int().nonnegative().optional(),
  rotation: z.number().optional(),
  thumbnailPath: z.string().optional(),
  posterPath: z.string().optional()
})

export const TranscriptionSchema = z.object({
  model: WhisperModelSchema,
  language: z.union([z.string().min(1), z.literal('auto')]),
  srtPath: z.string().min(1),
  wordsPath: z.string().nullable(),
  origin: z.enum(['whisper', 'uploaded-srt']),
  wordCount: z.number().int().nonnegative().optional(),
  elapsedMs: z.number().nonnegative().optional(),
  realtimeFactor: z.number().nonnegative().optional(),
  metalLine: z.string().optional(),
  whisperVersion: z.string().optional(),
  approximate: z.boolean().optional()
})

export const ProjectSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(200),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
  source: SourceSchema.nullable(),
  transcription: TranscriptionSchema.nullable(),
  transcriptionLanguage: WhisperLanguageSchema.default('auto'),
  clipsRunId: z.string().nullable(),
  uploadModeUsed: z.enum(['copy', 'reference']).nullable().default(null),
  steps: StepStateSchema
})

export type Project = z.infer<typeof ProjectSchema>
export type Source = z.infer<typeof SourceSchema>
export type Transcription = z.infer<typeof TranscriptionSchema>
