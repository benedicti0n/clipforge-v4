import { z } from 'zod'
import { UploadModeSchema } from './settings'

export const ACCEPTED_VIDEO_EXTENSIONS = ['mp4', 'mov', 'm4v', 'mkv', 'webm'] as const

export interface VideoPathValidation {
  path: string
  extension: string
  accepted: boolean
  reason: string | null
}

/** Pure path validation shared by drag/drop, the file picker and main-side inspection. */
export function validateVideoFilePath(filePath: string): VideoPathValidation {
  const trimmed = filePath.trim()
  const name = trimmed.split(/[\\/]/).pop() ?? ''
  const dot = name.lastIndexOf('.')
  const extension = dot >= 0 ? name.slice(dot + 1).toLowerCase() : ''
  const accepted = (ACCEPTED_VIDEO_EXTENSIONS as readonly string[]).includes(extension)
  return {
    path: trimmed,
    extension,
    accepted,
    reason: accepted
      ? null
      : `Unsupported .${extension || 'file'} — use ${ACCEPTED_VIDEO_EXTENSIONS.join(', ')}`
  }
}

export const SourceInspectSchema = z.object({
  path: z.string().min(1),
  name: z.string(),
  sizeBytes: z.number().int().nonnegative(),
  extension: z.string(),
  accepted: z.boolean(),
  reason: z.string().nullable()
})

export const SourceMetaSchema = z.object({
  version: z.literal(1),
  origin: z.enum(['upload', 'youtube']),
  title: z.string().nullable(),
  channel: z.string().nullable(),
  url: z.string().nullable(),
  durationMs: z.number().int().nonnegative(),
  width: z.number().int().nonnegative(),
  height: z.number().int().nonnegative(),
  fps: z.number().nonnegative(),
  sizeBytes: z.number().int().nonnegative(),
  videoCodec: z.string().nullable(),
  audioCodec: z.string().nullable(),
  bitrate: z.number().int().nonnegative().nullable(),
  rotation: z.number().nullable(),
  thumbnailUrl: z.string().nullable(),
  thumbnailPath: z.string().nullable(),
  posterPath: z.string().nullable(),
  uploadModeUsed: UploadModeSchema.nullable(),
  ytdlpVersion: z.string().nullable(),
  fetchedAt: z.string()
})

export const YtdlpStatusSchema = z.object({
  available: z.boolean(),
  path: z.string().nullable(),
  version: z.string().nullable(),
  managed: z.boolean(),
  source: z.enum(['homebrew', 'managed', 'path', 'none']),
  updateCommand: z.string().nullable(),
  installSupported: z.boolean()
})

export const YtdlpResultSchema = z.object({
  jobId: z.string().nullable(),
  command: z.string().nullable()
})

export type SourceInspect = z.infer<typeof SourceInspectSchema>
export type SourceMeta = z.infer<typeof SourceMetaSchema>
export type YtdlpStatus = z.infer<typeof YtdlpStatusSchema>
export type YtdlpResult = z.infer<typeof YtdlpResultSchema>
