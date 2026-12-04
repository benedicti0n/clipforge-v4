import { mkdir, readdir, rename, rm, stat } from 'node:fs/promises'
import { basename, extname, join } from 'node:path'
import { nanoid } from 'nanoid'
import { AppError } from '@shared/errors'
import type { Project, Source } from '@shared/schemas/project'
import {
  ACCEPTED_VIDEO_EXTENSIONS,
  type SourceInspect,
  type SourceMeta,
  type YtdlpStatus
} from '@shared/schemas/source'
import type { UploadMode } from '@shared/schemas/settings'
import { parseYouTubeUrl } from '@shared/youtube'
import { writeJsonAtomic } from '../../stores/json-file'
import type { ProjectStore } from '../../stores/project-store'
import type { SettingsStore } from '../../stores/settings-store'
import { freeBytes, formatBytes, ensureFreeSpace } from '../disk'
import { generatePoster, probeMedia } from '../ffmpeg/probe'
import type { JobContext, JobManager } from '../../jobs/job-manager'
import {
  cleanupPartialDownloads,
  downloadYoutubeVideo,
  downloadThumbnail,
  getYtdlpStatus,
  installYtdlp,
  probeYoutube,
  updateManagedYtdlp
} from '../ytdlp'
import { decideUploadStrategy, sameVolume, streamedCopy, tryCloneFile } from './upload'

const VIDEO_FILE_RE = /^source\.(mp4|mov|m4v|mkv|webm)$/i
const LARGE_FILE_WARNING = 4 * 1024 ** 3

export interface SourceServiceDeps {
  userDataDir: string
  settings: SettingsStore
  projects: ProjectStore
  jobs: JobManager
}

export class SourceService {
  constructor(private readonly deps: SourceServiceDeps) {}

  async inspect(filePath: string): Promise<SourceInspect> {
    let info
    try {
      info = await stat(filePath)
    } catch {
      throw new AppError('FILE_NOT_FOUND', 'That file could not be found')
    }
    if (!info.isFile()) {
      throw new AppError('NOT_A_FILE', 'Please choose a video file, not a folder')
    }
    const extension = extname(filePath).slice(1).toLowerCase()
    const accepted = (ACCEPTED_VIDEO_EXTENSIONS as readonly string[]).includes(extension)
    return {
      path: filePath,
      name: basename(filePath),
      sizeBytes: info.size,
      extension,
      accepted,
      reason: accepted
        ? null
        : `Unsupported .${extension || 'file'} — use ${ACCEPTED_VIDEO_EXTENSIONS.join(', ')}`
    }
  }

  async startUpload(projectId: string, filePath: string): Promise<{ jobId: string }> {
    const inspect = await this.inspect(filePath)
    if (!inspect.accepted) {
      throw new AppError('INVALID_FILE_TYPE', inspect.reason ?? 'Unsupported video type')
    }
    await this.deps.projects.get(projectId)
    const jobId = this.deps.jobs.start(
      'source.upload',
      (context) => this.runUpload(projectId, inspect, context),
      { heavy: true }
    )
    return { jobId }
  }

  async startYoutube(projectId: string, url: string): Promise<{ jobId: string }> {
    parseYouTubeUrl(url)
    await this.deps.projects.get(projectId)
    const jobId = this.deps.jobs.start(
      'source.youtube',
      (context) => this.runYoutube(projectId, url, context),
      { heavy: true }
    )
    return { jobId }
  }

  async removeSource(projectId: string): Promise<Project> {
    const project = await this.deps.projects.get(projectId)
    const sourceDir = this.sourceDir(projectId)
    await this.removeSourceArtifacts(sourceDir, project)
    this.logProjectSource('Removed source', project)
    return this.deps.projects.clearSource(projectId)
  }

  async ytdlpStatus(): Promise<YtdlpStatus> {
    return getYtdlpStatus(this.deps.userDataDir)
  }

  startYtdlpInstall(): { jobId: string } {
    const jobId = this.deps.jobs.start(
      'ytdlp.install',
      async (context) => {
        const destination = await installYtdlp({
          userDataDir: this.deps.userDataDir,
          signal: context.signal,
          reportProgress: context.reportProgress,
          log: context.log
        })
        const status = await getYtdlpStatus(this.deps.userDataDir)
        context.log(`yt-dlp ready at ${destination} (${status.version ?? 'unknown version'})`)
      },
      { heavy: true }
    )
    return { jobId }
  }

  async startYtdlpUpdate(): Promise<{ jobId: string | null; command: string | null }> {
    const status = await getYtdlpStatus(this.deps.userDataDir)
    if (!status.available || !status.path) {
      throw new AppError('YTDLP_MISSING', 'yt-dlp is not installed yet')
    }
    if (!status.managed) {
      return {
        jobId: null,
        command: status.updateCommand ?? `brew upgrade yt-dlp`
      }
    }

    const jobId = this.deps.jobs.start(
      'ytdlp.update',
      async (context) => {
        const updated = await updateManagedYtdlp({
          userDataDir: this.deps.userDataDir,
          signal: context.signal,
          log: context.log
        })
        context.reportProgress(1)
        context.log(`yt-dlp is now ${updated.version ?? 'updated'}`)
      },
      { heavy: true }
    )
    return { jobId, command: null }
  }

  private async runUpload(
    projectId: string,
    inspect: SourceInspect,
    context: JobContext
  ): Promise<void> {
    const sourceDir = this.sourceDir(projectId)
    await mkdir(sourceDir, { recursive: true })
    const requestedMode = this.deps.settings.get().uploadMode
    let uploadModeUsed: UploadMode = requestedMode
    let temporaryPath: string | null = null

    try {
      context.log(
        `Selected ${inspect.name} (${formatBytes(inspect.sizeBytes)}, ${inspect.extension})`
      )
      if (inspect.sizeBytes > LARGE_FILE_WARNING) {
        context.log(
          `Large file warning: ${formatBytes(
            inspect.sizeBytes
          )} is over 4 GB. Copying or probing may take a while.`
        )
      }

      let mediaPath = inspect.path

      if (requestedMode === 'reference') {
        context.log('Reference mode: the original file will not be copied or deleted.')
        context.reportProgress(0.1)
      } else {
        temporaryPath = join(sourceDir, `.incoming-${nanoid(8)}.${inspect.extension}`)
        const cloneStarted = performance.now()
        try {
          if (!(await sameVolume(inspect.path, sourceDir))) {
            throw new Error('source and project are on different volumes')
          }
          await tryCloneFile(inspect.path, temporaryPath)
          context.log(
            `APFS clone completed in ${Math.round(
              performance.now() - cloneStarted
            )} ms (no extra disk space used).`
          )
          context.reportProgress(0.45)
        } catch (cloneError) {
          context.log(
            `APFS clone unavailable (${errorText(
              cloneError
            )}); checking whether a streamed copy fits.`
          )
          await rm(temporaryPath, { force: true }).catch(() => undefined)

          const available = await freeBytes(sourceDir)
          const strategy = decideUploadStrategy({
            requestedMode,
            freeBytes: available,
            neededBytes: inspect.sizeBytes
          })
          if (strategy.mode === 'reference') {
            uploadModeUsed = 'reference'
            context.log(strategy.reason)
            mediaPath = inspect.path
            temporaryPath = null
          } else {
            await ensureFreeSpace(sourceDir, inspect.sizeBytes)
            context.log(`Streaming a copy of ${formatBytes(inspect.sizeBytes)}…`)
            await streamedCopy({
              source: inspect.path,
              destination: temporaryPath,
              sizeBytes: inspect.sizeBytes,
              signal: context.signal,
              onProgress: (progress) => context.reportProgress(0.1 + progress * 0.35)
            })
            context.log('Streamed copy complete.')
            mediaPath = temporaryPath
          }
        }

        if (uploadModeUsed === 'copy' && mediaPath !== inspect.path) {
          context.reportProgress(0.5)
        }
      }

      const probeStarted = performance.now()
      const probe = await probeMedia(mediaPath, this.deps.userDataDir)
      context.log(
        `ffprobe: ${probe.width}×${probe.height} · ${probe.fps || 0} fps · ${
          probe.videoCodec
        }/${probe.audioCodec ?? 'no audio'} in ${Math.round(performance.now() - probeStarted)} ms`
      )
      context.reportProgress(0.7)

      const posterPath = join(sourceDir, 'poster.jpg')
      const posterStarted = performance.now()
      const poster = await generatePoster({
        input: mediaPath,
        output: posterPath,
        userDataDir: this.deps.userDataDir,
        signal: context.signal,
        log: context.log
      })
      context.log(`Poster step took ${Math.round(performance.now() - posterStarted)} ms.`)
      context.reportProgress(0.9)

      let finalPath = mediaPath
      if (temporaryPath) {
        finalPath = join(sourceDir, `source.${inspect.extension}`)
        await rename(temporaryPath, finalPath)
        temporaryPath = null
      }

      await this.cleanupOldMedia(sourceDir, uploadModeUsed === 'copy' ? basename(finalPath) : null)

      const title = basename(inspect.name, extname(inspect.name))
      const source: Source = {
        kind: 'upload',
        path: finalPath,
        title,
        durationMs: probe.durationMs,
        width: probe.width,
        height: probe.height,
        fps: probe.fps,
        sizeBytes: probe.sizeBytes || inspect.sizeBytes,
        videoCodec: probe.videoCodec,
        audioCodec: probe.audioCodec ?? undefined,
        bitrate: probe.bitrate ?? undefined,
        rotation: probe.rotation,
        posterPath: poster ?? undefined
      }

      await this.writeMeta(projectId, {
        version: 1,
        origin: 'upload',
        title,
        channel: null,
        url: null,
        durationMs: probe.durationMs,
        width: probe.width,
        height: probe.height,
        fps: probe.fps,
        sizeBytes: source.sizeBytes ?? inspect.sizeBytes,
        videoCodec: probe.videoCodec,
        audioCodec: probe.audioCodec,
        bitrate: probe.bitrate,
        rotation: probe.rotation,
        thumbnailUrl: null,
        thumbnailPath: null,
        posterPath: poster,
        uploadModeUsed,
        ytdlpVersion: null,
        fetchedAt: new Date().toISOString()
      })

      await this.deps.projects.updateSource(projectId, source, uploadModeUsed)
      await this.deps.projects.setStepStatus(projectId, 'source', 'done')
      context.reportProgress(1)
      context.log(
        `Source ready — ${
          uploadModeUsed === 'reference' ? 'referenced in place' : 'stored in the project'
        }.`
      )
    } catch (error) {
      if (temporaryPath) await rm(temporaryPath, { force: true }).catch(() => undefined)
      if (context.signal.aborted) {
        const current = await this.deps.projects.get(projectId).catch(() => null)
        if (current && !current.source) {
          await this.deps.projects
            .setStepStatus(projectId, 'source', 'ready')
            .catch(() => undefined)
        }
      } else {
        await this.markErrorIfNoSource(projectId)
      }
      throw error
    }
  }

  private async runYoutube(projectId: string, url: string, context: JobContext): Promise<void> {
    const sourceDir = this.sourceDir(projectId)
    await mkdir(sourceDir, { recursive: true })
    const ref = parseYouTubeUrl(url)

    try {
      context.log(`YouTube video ${ref.videoId}`)
      const metadata = await probeYoutube(ref.canonicalUrl, this.deps.userDataDir, context)
      context.reportProgress(0.08)

      const needed = metadata.filesizeApprox ?? 0
      if (needed > 0) {
        await ensureFreeSpace(sourceDir, needed)
        context.log(`Space check passed for ~${formatBytes(needed)} + 1 GiB margin.`)
      } else {
        await ensureFreeSpace(sourceDir, 0)
        context.log('Space check passed (size unknown, 1 GiB margin).')
      }

      const downloadStarted = performance.now()
      const mediaPath = await downloadYoutubeVideo({
        userDataDir: this.deps.userDataDir,
        metadata,
        sourceDir,
        context: {
          signal: context.signal,
          reportProgress: (progress) => context.reportProgress(0.1 + progress * 0.62),
          log: context.log
        }
      })
      const downloadMs = Math.round(performance.now() - downloadStarted)
      await this.cleanupOldMedia(sourceDir, basename(mediaPath))
      context.reportProgress(0.76)

      const thumbnailPath = await downloadThumbnail(
        metadata,
        join(sourceDir, 'thumbnail.jpg'),
        context.signal,
        context.log
      )
      context.reportProgress(0.8)

      const probeStarted = performance.now()
      const probe = await probeMedia(mediaPath, this.deps.userDataDir)
      context.log(
        `ffprobe: ${probe.width}×${probe.height} · ${probe.fps || 0} fps · ${
          probe.videoCodec
        }/${probe.audioCodec ?? 'no audio'} in ${Math.round(
          performance.now() - probeStarted
        )} ms (download ${downloadMs} ms)`
      )
      context.reportProgress(0.88)

      const posterStarted = performance.now()
      const poster = await generatePoster({
        input: mediaPath,
        output: join(sourceDir, 'poster.jpg'),
        userDataDir: this.deps.userDataDir,
        signal: context.signal,
        log: context.log
      })
      context.log(`Poster step took ${Math.round(performance.now() - posterStarted)} ms.`)
      context.reportProgress(0.96)

      const source: Source = {
        kind: 'youtube',
        path: mediaPath,
        url: ref.canonicalUrl,
        title: metadata.title,
        durationMs: probe.durationMs || metadata.durationMs,
        width: probe.width,
        height: probe.height,
        fps: probe.fps,
        sizeBytes: probe.sizeBytes,
        videoCodec: probe.videoCodec,
        audioCodec: probe.audioCodec ?? undefined,
        bitrate: probe.bitrate ?? undefined,
        rotation: probe.rotation,
        thumbnailPath: thumbnailPath ?? undefined,
        posterPath: poster ?? undefined
      }

      await this.writeMeta(projectId, {
        version: 1,
        origin: 'youtube',
        title: metadata.title,
        channel: metadata.channel,
        url: ref.canonicalUrl,
        durationMs: source.durationMs,
        width: probe.width,
        height: probe.height,
        fps: probe.fps,
        sizeBytes: probe.sizeBytes,
        videoCodec: probe.videoCodec,
        audioCodec: probe.audioCodec,
        bitrate: probe.bitrate,
        rotation: probe.rotation,
        thumbnailUrl: metadata.thumbnailUrl,
        thumbnailPath,
        posterPath: poster,
        uploadModeUsed: null,
        ytdlpVersion: (await getYtdlpStatus(this.deps.userDataDir)).version,
        fetchedAt: new Date().toISOString()
      })

      await this.deps.projects.updateSource(projectId, source, null)
      await this.deps.projects.setStepStatus(projectId, 'source', 'done')
      context.reportProgress(1)
      context.log(`Source ready — ${metadata.title}`)
    } catch (error) {
      await cleanupPartialDownloads(sourceDir)
      if (context.signal.aborted) {
        const current = await this.deps.projects.get(projectId).catch(() => null)
        if (current && !current.source) {
          await this.deps.projects
            .setStepStatus(projectId, 'source', 'ready')
            .catch(() => undefined)
        }
      } else {
        await this.markErrorIfNoSource(projectId)
      }
      throw error
    }
  }

  private async writeMeta(projectId: string, meta: SourceMeta): Promise<void> {
    await writeJsonAtomic(join(this.sourceDir(projectId), 'meta.json'), meta)
  }

  private sourceDir(projectId: string): string {
    return join(this.deps.settings.get().workspaceDir, projectId, 'source')
  }

  private async cleanupOldMedia(sourceDir: string, keepName: string | null): Promise<void> {
    const names = await readdir(sourceDir).catch(() => [] as string[])
    await Promise.all(
      names
        .filter(
          (name) =>
            VIDEO_FILE_RE.test(name) || name.startsWith('.incoming-') || name.includes('.part')
        )
        .filter((name) => name !== keepName)
        .map((name) => rm(join(sourceDir, name), { force: true }))
    )
  }

  private async removeSourceArtifacts(sourceDir: string, project: Project): Promise<void> {
    const names = await readdir(sourceDir).catch(() => [] as string[])
    const removable = new Set(['poster.jpg', 'thumbnail.jpg', 'meta.json'])
    await Promise.all(
      names.map(async (name) => {
        if (removable.has(name) || VIDEO_FILE_RE.test(name) || name.includes('.part')) {
          await rm(join(sourceDir, name), { force: true })
        }
      })
    )
    if (
      project.uploadModeUsed === 'copy' &&
      project.source?.path &&
      project.source.path.startsWith(sourceDir)
    ) {
      await rm(project.source.path, { force: true }).catch(() => undefined)
    }
  }

  private async markErrorIfNoSource(projectId: string): Promise<void> {
    try {
      const current = await this.deps.projects.get(projectId)
      if (!current.source) {
        await this.deps.projects.setStepStatus(projectId, 'source', 'error')
      }
    } catch {
      // Best effort; the job already carries the real error.
    }
  }

  private logProjectSource(prefix: string, project: Project): void {
    if (!project.source) return
    console.log(`${prefix}: ${project.source.path}`)
  }
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
