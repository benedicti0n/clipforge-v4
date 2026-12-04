import { chmod, mkdir, readdir, rename, rm, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'
import { AppError } from '@shared/errors'
import type { YtdlpStatus } from '@shared/schemas/source'
import { parseYouTubeUrl } from '@shared/youtube'
import { binaryVersion, findBinary } from '../binaries'
import { ensureFreeSpace } from '../disk'
import { runProcess } from '../process'
import { parseYtDlpProgress } from './progress'

const YTDLP_LATEST_URL = 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_macos'
const YOUTUBE_FORMAT =
  'bv*[vcodec^=avc1][height<=1080]+ba[ext=m4a]/bv*[height<=1080][vcodec!^=av01]+ba/b[height<=1080]'
const PROGRESS_TEMPLATE =
  'download:clipforge:%(progress.percent)s|%(progress.downloaded_bytes)s|%(progress.total_bytes)s|%(progress.total_bytes_estimate)s|%(progress.speed)s|%(progress.eta)s'

const RawFormatSchema = z
  .object({
    filesize: z.number().nullable().optional(),
    filesize_approx: z.number().nullable().optional(),
    tbr: z.number().nullable().optional()
  })
  .passthrough()

const RawYoutubeSchema = z
  .object({
    id: z.string(),
    title: z.string().optional(),
    channel: z.string().optional(),
    uploader: z.string().optional(),
    duration: z.number().optional(),
    tbr: z.number().optional(),
    thumbnail: z.string().optional(),
    webpage_url: z.string().optional(),
    filesize_approx: z.number().nullable().optional(),
    requested_formats: z.array(RawFormatSchema).optional(),
    formats: z.array(RawFormatSchema).optional()
  })
  .passthrough()

export interface YoutubeMetadata {
  videoId: string
  title: string
  channel: string
  durationMs: number
  thumbnailUrl: string | null
  webpageUrl: string
  filesizeApprox: number | null
}

export function parseYoutubeMetadata(raw: unknown): YoutubeMetadata {
  const parsed = RawYoutubeSchema.safeParse(raw)
  if (!parsed.success) {
    throw new AppError('YOUTUBE_METADATA_INVALID', 'yt-dlp returned unexpected video metadata')
  }
  const data = parsed.data
  const requested = data.requested_formats ?? []
  const requestedSizes = requested
    .map((format) => format.filesize ?? format.filesize_approx)
    .filter((size): size is number => typeof size === 'number' && size > 0)
  const formatSizes = (data.formats ?? [])
    .map((format) => format.filesize_approx ?? format.filesize ?? 0)
    .filter((size) => size > 0)

  let filesizeApprox: number | null = null
  if (requested.length > 0 && requestedSizes.length === requested.length) {
    // Best case: yt-dlp ran with the same -f selector and reports the exact requested formats.
    filesizeApprox = requestedSizes.reduce((sum, size) => sum + size, 0)
  } else {
    const requestedTbr = requested.reduce((sum, format) => sum + (format.tbr ?? 0), 0)
    const tbr = requestedTbr > 0 ? requestedTbr : (data.tbr ?? 0)
    if (tbr > 0 && data.duration && data.duration > 0) {
      // kbit/s → bytes for the whole duration.
      filesizeApprox = Math.round(((tbr * 1000) / 8) * data.duration)
    } else if (data.filesize_approx && data.filesize_approx > 0) {
      filesizeApprox = data.filesize_approx
    } else if (formatSizes.length > 0) {
      filesizeApprox = Math.max(...formatSizes)
    }
  }

  return {
    videoId: data.id,
    title: data.title?.trim() || 'YouTube video',
    channel: data.channel?.trim() || data.uploader?.trim() || 'Unknown channel',
    durationMs: Math.round((data.duration ?? 0) * 1000),
    thumbnailUrl: data.thumbnail ?? null,
    webpageUrl: data.webpage_url ?? `https://www.youtube.com/watch?v=${data.id}`,
    filesizeApprox
  }
}

export async function getYtdlpStatus(userDataDir: string): Promise<YtdlpStatus> {
  const lookup = await findBinary('yt-dlp', userDataDir)
  if (!lookup.path) {
    return {
      available: false,
      path: null,
      version: null,
      managed: false,
      source: 'none',
      updateCommand: null,
      installSupported: true
    }
  }

  const version = await binaryVersion(lookup.path)
  const managed = lookup.source === 'managed'
  return {
    available: Boolean(version),
    path: lookup.path,
    version,
    managed,
    source: lookup.source,
    updateCommand: lookup.source === 'homebrew' ? 'brew upgrade yt-dlp' : null,
    installSupported: true
  }
}

export function buildDownloadArgs(url: string, outputTemplate: string): string[] {
  return [
    '-f',
    YOUTUBE_FORMAT,
    '--merge-output-format',
    'mp4',
    '--force-overwrites',
    '-o',
    outputTemplate,
    '--newline',
    '--no-playlist',
    '--progress-template',
    PROGRESS_TEMPLATE,
    url
  ]
}

export interface YoutubeJobContext {
  signal: AbortSignal
  reportProgress: (progress: number) => void
  log: (line: string) => void
}

export async function probeYoutube(
  url: string,
  userDataDir: string,
  context: Pick<YoutubeJobContext, 'signal' | 'log'>
): Promise<YoutubeMetadata> {
  const ref = parseYouTubeUrl(url)
  const status = await getYtdlpStatus(userDataDir)
  if (!status.path || !status.available) {
    throw new AppError(
      'YTDLP_MISSING',
      'yt-dlp is not installed. Install it from the Source step or run: brew install yt-dlp'
    )
  }

  const started = performance.now()
  const result = await runProcess(
    status.path,
    ['-f', YOUTUBE_FORMAT, '-J', '--no-playlist', '--no-warnings', ref.canonicalUrl],
    {
      signal: context.signal,
      timeoutMs: 120_000,
      onStderrLine: (line) => {
        if (line.trim() && !line.startsWith('[debug]')) context.log(line)
      }
    }
  )
  const metadata = parseYoutubeMetadata(JSON.parse(result.stdout))
  context.log(
    `Metadata: ${metadata.title} — ${metadata.channel} (${(metadata.durationMs / 1000).toFixed(
      0
    )}s) in ${Math.round(performance.now() - started)} ms`
  )
  return metadata
}

function removeOldPartialFiles(sourceDir: string): Promise<void> {
  return readdir(sourceDir)
    .then(async (names) => {
      await Promise.all(
        names
          .filter(
            (name) =>
              name.includes('.part') || name.endsWith('.ytdl') || /^source\.f\d+\./i.test(name)
          )
          .map((name) => rm(join(sourceDir, name), { force: true }))
      )
    })
    .catch(() => undefined)
}

export const cleanupPartialDownloads = removeOldPartialFiles

export async function downloadYoutubeVideo(options: {
  userDataDir: string
  metadata: YoutubeMetadata
  sourceDir: string
  context: YoutubeJobContext
}): Promise<string> {
  const { userDataDir, metadata, sourceDir, context } = options
  const status = await getYtdlpStatus(userDataDir)
  if (!status.path) {
    throw new AppError('YTDLP_MISSING', 'yt-dlp is not installed')
  }

  await mkdir(sourceDir, { recursive: true })
  const outputTemplate = join(sourceDir, 'source.%(ext)s')
  const args = buildDownloadArgs(metadata.webpageUrl, outputTemplate)
  context.log(`Downloading with ${status.path} (${status.version ?? 'unknown version'})`)

  let lastBucket = -1
  try {
    await runProcess(status.path, args, {
      signal: context.signal,
      timeoutMs: 30 * 60_000,
      onStdoutLine: (line) => {
        const progress = parseYtDlpProgress(line)
        if (progress?.percent !== null && progress?.percent !== undefined) {
          context.reportProgress(progress.percent / 100)
          const bucket = Math.floor(progress.percent / 10)
          if (bucket > lastBucket) {
            lastBucket = bucket
            const parts = [`${progress.percent.toFixed(1)}%`]
            if (progress.totalBytes) {
              parts.push(
                `${((progress.downloadedBytes ?? 0) / 1024 ** 2).toFixed(1)} / ${(
                  progress.totalBytes /
                  1024 ** 2
                ).toFixed(1)} MB`
              )
            }
            if (progress.speedBps) {
              parts.push(`${(progress.speedBps / 1024 ** 2).toFixed(1)} MB/s`)
            }
            context.log(`[download] ${parts.join(' · ')}`)
          }
        } else if (line.trim() && !line.startsWith('[download]')) {
          context.log(line)
        }
      },
      onStderrLine: (line) => {
        if (line.trim() && !parseYtDlpProgress(line)) context.log(line)
      }
    })
  } catch (error) {
    await removeOldPartialFiles(sourceDir)
    throw error
  }

  const names = await readdir(sourceDir)
  const candidates: Array<{ path: string; size: number }> = []
  for (const name of names) {
    if (name.includes('.part') || name.startsWith('thumbnail.') || name === 'meta.json') continue
    if (!/\.(mp4|mov|m4v|mkv|webm)$/i.test(name)) continue
    const path = join(sourceDir, name)
    const info = await stat(path)
    if (info.isFile()) candidates.push({ path, size: info.size })
  }
  candidates.sort((a, b) => {
    const aMp4 = a.path.endsWith('.mp4') ? 1 : 0
    const bMp4 = b.path.endsWith('.mp4') ? 1 : 0
    return bMp4 - aMp4 || b.size - a.size
  })
  const selected = candidates[0]
  if (!selected) {
    throw new AppError('YOUTUBE_DOWNLOAD_EMPTY', 'yt-dlp finished but produced no video file')
  }
  context.log(`Saved ${selected.path} (${(selected.size / 1024 ** 2).toFixed(1)} MB)`)
  context.reportProgress(1)
  return selected.path
}

export async function downloadThumbnail(
  metadata: YoutubeMetadata,
  destination: string,
  signal: AbortSignal,
  log: (line: string) => void
): Promise<string | null> {
  if (!metadata.thumbnailUrl) return null
  try {
    const response = await fetch(metadata.thumbnailUrl, { signal })
    if (!response.ok) {
      log(`Thumbnail download failed (${response.status}); continuing without one.`)
      return null
    }
    const buffer = Buffer.from(await response.arrayBuffer())
    await writeFile(destination, buffer)
    log(`Thumbnail saved (${Math.round(buffer.length / 1024)} KB)`)
    return destination
  } catch (error) {
    if (signal.aborted) throw error
    log(`Thumbnail download failed: ${error instanceof Error ? error.message : String(error)}`)
    return null
  }
}

export interface YtdlpInstallHooks {
  fetch: (
    url: string,
    init: { signal: AbortSignal }
  ) => Promise<{ ok: boolean; status: number; arrayBuffer(): Promise<ArrayBuffer> }>
  writeFile: (path: string, data: Buffer) => Promise<void>
  chmod: (path: string, mode: number) => Promise<void>
  rename: (from: string, to: string) => Promise<void>
  remove: (path: string) => Promise<void>
  verify: (path: string, signal: AbortSignal) => Promise<void>
  ensureSpace: (path: string, bytes: number) => Promise<void>
}

const defaultInstallHooks: YtdlpInstallHooks = {
  fetch: (url, init) => fetch(url, init),
  writeFile: async (path, data) => writeFile(path, data),
  chmod: async (path, mode) => chmod(path, mode),
  rename: async (from, to) => rename(from, to),
  remove: async (path) => rm(path, { force: true }),
  verify: async (path, signal) => {
    await runProcess(path, ['--version'], { signal, timeoutMs: 30_000 })
  },
  ensureSpace: async (path, bytes) => ensureFreeSpace(path, bytes)
}

export async function installYtdlp(options: {
  userDataDir: string
  signal: AbortSignal
  reportProgress: (progress: number) => void
  log: (line: string) => void
  hooks?: Partial<YtdlpInstallHooks>
}): Promise<string> {
  const io: YtdlpInstallHooks = { ...defaultInstallHooks, ...options.hooks }
  const binDir = join(options.userDataDir, 'bin')
  await mkdir(binDir, { recursive: true })
  await io.ensureSpace(binDir, 80 * 1024 ** 2)

  options.log('Downloading the official yt-dlp_macos binary from GitHub…')
  options.reportProgress(0.05)
  const response = await io.fetch(YTDLP_LATEST_URL, { signal: options.signal })
  if (!response.ok) {
    throw new AppError('YTDLP_INSTALL_FAILED', `GitHub returned ${response.status}`)
  }
  const buffer = Buffer.from(await response.arrayBuffer())
  options.reportProgress(0.75)
  options.log(`Downloaded ${(buffer.length / 1024 ** 2).toFixed(1)} MB`)

  const temporary = join(binDir, `yt-dlp.tmp-${Date.now()}`)
  const destination = join(binDir, 'yt-dlp')
  try {
    await io.writeFile(temporary, buffer)
    await io.chmod(temporary, 0o755)
    await io.verify(temporary, options.signal)
    await io.rename(temporary, destination)
    await io.chmod(destination, 0o755)
    options.reportProgress(1)
    options.log(`Installed ${destination}`)
    return destination
  } catch (error) {
    await io.remove(temporary).catch(() => undefined)
    throw error
  }
}

export async function updateManagedYtdlp(options: {
  userDataDir: string
  signal: AbortSignal
  log: (line: string) => void
}): Promise<YtdlpStatus> {
  const status = await getYtdlpStatus(options.userDataDir)
  if (!status.path) throw new AppError('YTDLP_MISSING', 'yt-dlp is not installed')
  if (!status.managed) {
    throw new AppError('YTDLP_NOT_MANAGED', 'This yt-dlp is managed by Homebrew')
  }
  options.log('Running yt-dlp -U…')
  await runProcess(status.path, ['-U'], {
    signal: options.signal,
    timeoutMs: 180_000,
    onStdoutLine: options.log,
    onStderrLine: options.log
  })
  return getYtdlpStatus(options.userDataDir)
}
