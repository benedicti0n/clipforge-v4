import { mkdir, rename, rm, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { AppError } from '@shared/errors'
import type { CutInfo } from '@shared/schemas/studio'
import { cutHash, parseKeyframeTimes, planCut } from '@shared/studio/cut'
import { chromiumPlayable } from '@shared/studio/sync'
import type { JobContext } from '../../jobs/job-manager'
import { findBinary } from '../binaries'
import { ensureFreeSpace } from '../disk'
import { runProcess } from '../process'
import type { SettingsStore } from '../../stores/settings-store'

export interface CutClipInput {
  projectId: string
  clipId: string
  clipIndex: number
  clipStartMs: number
  clipEndMs: number
  topic: string
  sourcePath: string
  sourceDurationMs: number
  fps: number
  videoCodec: string
  sourceBitrate: number | null
  paddingSec: number
  forceReencode?: boolean
}

export interface CutterDeps {
  userDataDir: string
  settings: SettingsStore
}

const FORCE_REENCODE_ENV = 'CLIPFORGE_FORCE_CUT_REENCODE'

function slugify(topic: string): string {
  return (
    topic
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'clip'
  )
}

function outputFormat(codec: string): 'mp4' | 'webm' | null {
  const value = codec.toLowerCase()
  if (value === 'h264' || value === 'hevc') return 'mp4'
  if (value === 'vp8' || value === 'vp9' || value === 'av1') return 'webm'
  return null
}

function seconds(ms: number): string {
  return (ms / 1000).toFixed(3)
}

export class CutterService {
  constructor(private readonly deps: CutterDeps) {}

  async probeKeyframes(
    sourcePath: string,
    wantStartMs: number,
    signal: AbortSignal
  ): Promise<number[]> {
    const ffprobe = await this.binary('ffprobe')
    const start = Math.max(0, wantStartMs / 1000 - 20)
    const end = wantStartMs / 1000 + 0.5
    const result = await runProcess(
      ffprobe,
      [
        '-v',
        'error',
        '-select_streams',
        'v:0',
        '-skip_frame',
        'nokey',
        '-show_entries',
        'frame=pts_time',
        '-of',
        'csv=p=0',
        '-read_intervals',
        `${start.toFixed(3)}%${end.toFixed(3)}`,
        sourcePath
      ],
      { signal, timeoutMs: 60_000 }
    )
    return parseKeyframeTimes(result.stdout)
  }

  async cutClip(input: CutClipInput, context: JobContext): Promise<CutInfo> {
    const ffmpeg = await this.binary('ffmpeg')
    const projectDir = join(this.deps.settings.get().workspaceDir, input.projectId)
    const rawDir = join(projectDir, 'clips', 'raw')
    const thumbDir = join(projectDir, 'clips', 'thumbs')
    await mkdir(rawDir, { recursive: true })
    await mkdir(thumbDir, { recursive: true })

    const keyframes = await this.probeKeyframes(input.sourcePath, input.clipStartMs, context.signal)
    const plan = planCut({
      clipStartMs: input.clipStartMs,
      clipEndMs: input.clipEndMs,
      paddingSec: input.paddingSec,
      sourceDurationMs: input.sourceDurationMs,
      fps: input.fps,
      keyframeTimesMs: keyframes
    })
    const wantedFormat = outputFormat(input.videoCodec)
    const startMs = wantedFormat ? plan.cutStartMs : plan.wantStartMs
    const endMs = plan.wantEndMs
    const durationMs = Math.max(1, endMs - startMs)
    const prefix = String(input.clipIndex + 1).padStart(2, '0')
    const slug = slugify(input.topic)
    let outputPath = join(rawDir, `${prefix}-${slug}.${wantedFormat ?? 'mp4'}`)
    const token = `${process.pid}-${Date.now().toString(36)}`
    const copyTemp = join(rawDir, `.${prefix}-${slug}.copy-${token}.${wantedFormat ?? 'mp4'}`)
    const reencodeTemp = join(rawDir, `.${prefix}-${slug}.encode-${token}.mp4`)
    const thumbnailPath = join(thumbDir, `${prefix}.jpg`)

    const bitrate = input.sourceBitrate ?? 4_000_000
    const neededBytes = Math.ceil((bitrate / 8) * (durationMs / 1000) * 1.1) + 2 * 1024 * 1024
    await ensureFreeSpace(projectDir, neededBytes, 100 * 1024 * 1024)

    context.log(
      `Cut ${input.clipIndex + 1}: ${seconds(startMs)} → ${seconds(endMs)} (${(
        durationMs / 1000
      ).toFixed(1)} s, ${wantedFormat ?? 'reencode'})`
    )

    const forceReencode =
      input.forceReencode === true ||
      process.env[FORCE_REENCODE_ENV] === '1' ||
      !chromiumPlayable(input.videoCodec)
    let mode: 'copy' | 'reencode' = 'reencode'
    let cutStartMs = plan.wantStartMs
    let cutEndMs = plan.wantEndMs

    try {
      if (wantedFormat && !forceReencode) {
        try {
          await this.copyCut(
            ffmpeg,
            input.sourcePath,
            startMs,
            endMs,
            copyTemp,
            wantedFormat,
            context
          )
          await rename(copyTemp, outputPath)
          mode = 'copy'
          cutStartMs = plan.cutStartMs
          cutEndMs = plan.wantEndMs
          context.log(`Cut ${input.clipIndex + 1}: stream copy ok`)
        } catch (error) {
          if (context.signal.aborted) throw new Error('Job cancelled', { cause: error })
          await rm(copyTemp, { force: true })
          context.log(
            `Cut ${input.clipIndex + 1}: copy failed (${error instanceof Error ? error.message : String(error)}), re-encoding`
          )
        }
      }

      if (mode !== 'copy') {
        mode = 'reencode'
        cutStartMs = plan.wantStartMs
        cutEndMs = plan.wantEndMs
        outputPath = join(rawDir, `${prefix}-${slug}.mp4`)
        await this.reencodeCut(
          ffmpeg,
          input.sourcePath,
          plan.wantStartMs,
          plan.wantEndMs,
          reencodeTemp,
          context
        )
        await rename(reencodeTemp, outputPath)
      }

      await this.makeThumbnail(ffmpeg, input.sourcePath, input.clipStartMs, thumbnailPath, context)
      const sizeBytes = await stat(outputPath).then((entry) => entry.size)
      return {
        clipId: input.clipId,
        path: outputPath,
        thumbnailPath,
        cutStartMs,
        cutEndMs,
        paddingSec: input.paddingSec,
        codec: mode === 'copy' ? input.videoCodec : 'h264',
        sizeBytes,
        mode,
        hash: cutHash(input.clipStartMs, input.clipEndMs, input.paddingSec),
        createdAt: new Date().toISOString()
      }
    } finally {
      await rm(copyTemp, { force: true }).catch(() => undefined)
      await rm(reencodeTemp, { force: true }).catch(() => undefined)
    }
  }

  private async copyCut(
    ffmpeg: string,
    sourcePath: string,
    startMs: number,
    endMs: number,
    outputPath: string,
    extension: 'mp4' | 'webm',
    context: JobContext
  ): Promise<void> {
    const args = [
      '-y',
      '-ss',
      seconds(startMs),
      '-i',
      sourcePath,
      '-to',
      seconds(endMs - startMs),
      '-map',
      '0:v:0',
      '-map',
      '0:a:0?',
      '-c',
      'copy',
      '-avoid_negative_ts',
      'make_zero'
    ]
    if (extension === 'mp4') args.push('-movflags', '+faststart')
    args.push(outputPath)
    await runProcess(ffmpeg, args, {
      signal: context.signal,
      onStderrLine: (line) => {
        if (line.includes('Error') || line.includes('error')) context.log(line)
      }
    })
  }

  private async reencodeCut(
    ffmpeg: string,
    sourcePath: string,
    startMs: number,
    endMs: number,
    outputPath: string,
    context: JobContext
  ): Promise<void> {
    const duration = seconds(endMs - startMs)
    const hardwareArgs = [
      '-y',
      '-hwaccel',
      'videotoolbox',
      '-ss',
      seconds(startMs),
      '-i',
      sourcePath,
      '-t',
      duration,
      '-map',
      '0:v:0',
      '-map',
      '0:a:0?',
      '-c:v',
      'h264_videotoolbox',
      '-b:v',
      '8M',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      '-b:a',
      '192k',
      '-movflags',
      '+faststart',
      outputPath
    ]
    try {
      await runProcess(ffmpeg, hardwareArgs, { signal: context.signal })
      return
    } catch (error) {
      if (context.signal.aborted) throw new Error('Job cancelled', { cause: error })
      context.log(
        `VideoToolbox encode failed (${error instanceof Error ? error.message : String(error)}); using libx264`
      )
      await rm(outputPath, { force: true })
    }

    await runProcess(
      ffmpeg,
      [
        '-y',
        '-ss',
        seconds(startMs),
        '-i',
        sourcePath,
        '-t',
        duration,
        '-map',
        '0:v:0',
        '-map',
        '0:a:0?',
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        '20',
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'aac',
        '-b:a',
        '192k',
        '-movflags',
        '+faststart',
        outputPath
      ],
      { signal: context.signal }
    )
  }

  private async makeThumbnail(
    ffmpeg: string,
    sourcePath: string,
    clipStartMs: number,
    thumbnailPath: string,
    context: JobContext
  ): Promise<void> {
    try {
      await runProcess(
        ffmpeg,
        [
          '-y',
          '-hwaccel',
          'videotoolbox',
          '-ss',
          seconds(clipStartMs),
          '-i',
          sourcePath,
          '-frames:v',
          '1',
          '-vf',
          'scale=320:-2',
          '-q:v',
          '3',
          thumbnailPath
        ],
        { signal: context.signal, timeoutMs: 60_000 }
      )
    } catch (error) {
      if (context.signal.aborted) throw new Error('Job cancelled', { cause: error })
      context.log(
        `Thumbnail failed (${error instanceof Error ? error.message : String(error)}); continuing`
      )
    }
  }

  private async binary(name: 'ffmpeg' | 'ffprobe'): Promise<string> {
    const found = await findBinary(name, this.deps.userDataDir)
    if (!found.path) {
      throw new AppError(
        'BINARY_MISSING',
        `${name} was not found. Install it with: brew install ffmpeg`
      )
    }
    return found.path
  }
}
