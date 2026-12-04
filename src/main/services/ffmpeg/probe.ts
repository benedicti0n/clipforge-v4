import { z } from 'zod'
import { AppError } from '@shared/errors'
import { findBinary } from '../binaries'
import { runProcess } from '../process'

const SideDataSchema = z
  .object({
    rotation: z.number().optional()
  })
  .passthrough()

const StreamSchema = z
  .object({
    codec_type: z.string().optional(),
    codec_name: z.string().optional(),
    width: z.number().optional(),
    height: z.number().optional(),
    avg_frame_rate: z.string().optional(),
    r_frame_rate: z.string().optional(),
    duration: z.string().optional(),
    bit_rate: z.string().optional(),
    tags: z.record(z.string(), z.string()).optional(),
    side_data_list: z.array(SideDataSchema).optional()
  })
  .passthrough()

const FfprobeSchema = z
  .object({
    streams: z.array(StreamSchema),
    format: z
      .object({
        duration: z.string().optional(),
        bit_rate: z.string().optional(),
        size: z.string().optional(),
        tags: z.record(z.string(), z.string()).optional()
      })
      .passthrough()
  })
  .passthrough()

export interface ProbeResult {
  durationMs: number
  width: number
  height: number
  fps: number
  videoCodec: string
  audioCodec: string | null
  bitrate: number | null
  rotation: number
  sizeBytes: number
}

export function parseFrameRate(value: string | undefined): number {
  if (!value) return 0
  const [numeratorRaw, denominatorRaw] = value.split('/')
  const numerator = Number(numeratorRaw)
  const denominator = denominatorRaw === undefined ? 1 : Number(denominatorRaw)
  if (!Number.isFinite(numerator) || !Number.isFinite(denominator) || denominator === 0) return 0
  return Math.round((numerator / denominator) * 1000) / 1000
}

function optionalNumber(value: string | undefined | null): number | null {
  if (!value) return null
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

export function parseFfprobeJson(raw: unknown): ProbeResult {
  const parsed = FfprobeSchema.safeParse(raw)
  if (!parsed.success) {
    throw new AppError('FFPROBE_INVALID', 'ffprobe returned unexpected JSON')
  }

  const video = parsed.data.streams.find((stream) => stream.codec_type === 'video')
  if (!video) {
    throw new AppError('INVALID_MEDIA', 'The file has no video stream')
  }
  const audio = parsed.data.streams.find((stream) => stream.codec_type === 'audio')
  const durationSeconds =
    optionalNumber(parsed.data.format.duration) ?? optionalNumber(video.duration) ?? 0
  const rotation =
    video.side_data_list?.find((entry) => entry.rotation !== undefined)?.rotation ??
    optionalNumber(video.tags?.rotate) ??
    0

  return {
    durationMs: Math.max(0, Math.round(durationSeconds * 1000)),
    width: video.width ?? 0,
    height: video.height ?? 0,
    fps: parseFrameRate(video.avg_frame_rate ?? video.r_frame_rate),
    videoCodec: video.codec_name ?? 'unknown',
    audioCodec: audio?.codec_name ?? null,
    bitrate: optionalNumber(parsed.data.format.bit_rate) ?? optionalNumber(video.bit_rate) ?? null,
    rotation,
    sizeBytes: optionalNumber(parsed.data.format.size) ?? 0
  }
}

export async function probeMedia(file: string, userDataDir: string): Promise<ProbeResult> {
  const lookup = await findBinary('ffprobe', userDataDir)
  if (!lookup.path) {
    throw new AppError('FFPROBE_MISSING', 'ffprobe is not installed. Run: brew install ffmpeg')
  }
  const result = await runProcess(
    lookup.path,
    ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', file],
    { timeoutMs: 60_000 }
  )
  let json: unknown
  try {
    json = JSON.parse(result.stdout)
  } catch {
    throw new AppError('FFPROBE_INVALID', 'ffprobe did not return valid JSON')
  }
  return parseFfprobeJson(json)
}

export async function generatePoster(options: {
  input: string
  output: string
  userDataDir: string
  signal: AbortSignal
  log: (line: string) => void
}): Promise<string | null> {
  const lookup = await findBinary('ffmpeg', options.userDataDir)
  if (!lookup.path) {
    options.log('ffmpeg is missing; skipping poster.')
    return null
  }

  const attempts = [
    ['-ss', '1', '-hwaccel', 'videotoolbox'],
    ['-ss', '1'],
    ['-ss', '0.1']
  ]

  for (const [index, seek] of attempts.entries()) {
    try {
      await runProcess(
        lookup.path,
        [
          '-hide_banner',
          '-loglevel',
          'error',
          ...seek,
          '-i',
          options.input,
          '-frames:v',
          '1',
          '-q:v',
          '2',
          '-y',
          options.output
        ],
        { signal: options.signal, timeoutMs: 120_000 }
      )
      options.log(
        index === 0
          ? 'Poster captured with VideoToolbox hardware decode.'
          : 'Poster captured with software decode.'
      )
      return options.output
    } catch (error) {
      if (options.signal.aborted) throw error
      options.log(`Poster attempt ${index + 1} failed; trying a fallback.`)
    }
  }
  options.log('Could not generate a poster; the video preview still works.')
  return null
}
