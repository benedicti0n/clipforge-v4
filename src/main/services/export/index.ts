import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises'
import { join, relative } from 'node:path'
import { shell, utilityProcess, type UtilityProcess } from 'electron'
import { AppError } from '@shared/errors'
import {
  ExportManifestSchema,
  type ExportRecord,
  type ExportStartResult
} from '@shared/schemas/studio'
import {
  bundleHash,
  captionFileName,
  exportClipRelativeFolder,
  exportBitrateFor,
  slugifyName,
  verifyExportProbe,
  type BundleEntry
} from '@shared/export'
import type { Project } from '@shared/schemas/project'
import { CaptionsRecordSchema } from '@shared/captions/schema'
import { captionsMarkdown } from '@shared/captions/humanizer'
import { ensureFreeSpace, formatBytes } from '../disk'
import { probeMedia } from '../ffmpeg/probe'
import type { JobContext, JobManager } from '../../jobs/job-manager'
import { writeJsonAtomic } from '../../stores/json-file'
import type { ProjectStore } from '../../stores/project-store'
import type { SettingsStore } from '../../stores/settings-store'
import type { StudioService } from '../studio'

interface WorkerDone {
  sizeBytes: number
  renderMs: number
  bundleMs: number
  bundleCached: boolean
  ensureBrowserMs: number
  encoder: string
  width: number
  height: number
  durationInFrames: number
  fps: number
}

interface WorkerMessage {
  type?: string
  line?: string
  message?: string
  progress?: number
  renderedFrames?: number
  encodedFrames?: number
  etaMs?: number | null
  result?: WorkerDone
}

export interface ExportServiceDeps {
  userDataDir: string
  appPath: string
  workerPath?: string
  bundleDirOverride?: string | null
  browserRoot?: string | null
  compositorDir?: string | null
  settings: SettingsStore
  projects: ProjectStore
  studio: StudioService
  jobs: JobManager
}

async function readTree(dir: string, root: string, entries: BundleEntry[]): Promise<void> {
  const listing = await readdir(dir, { withFileTypes: true })
  for (const item of listing) {
    const full = join(dir, item.name)
    if (item.isDirectory()) {
      await readTree(full, root, entries)
    } else if (item.isFile()) {
      entries.push({
        path: relative(root, full),
        content: await readFile(full, 'utf8')
      })
    }
  }
}

export class ExportService {
  constructor(private readonly deps: ExportServiceDeps) {}

  async start(projectId: string, clipId: string): Promise<ExportStartResult> {
    const project = await this.deps.projects.get(projectId)
    if (!project.source) throw new AppError('NO_SOURCE', 'Add a source video first')
    const built = await this.deps.studio.buildComposition(projectId, clipId)
    const outputFolder = this.outputFolder(project)
    const profileLabel =
      built.watermarkName ??
      (built.edits.watermarkEnabled && built.edits.watermark ? 'Custom watermark' : 'No watermark')
    const relative = exportClipRelativeFolder(profileLabel, built.clip.index, built.clip.clip.topic)
    const base = relative.split('/').at(-1) ?? 'clip'
    const clipFolder = join(outputFolder, relative)
    await mkdir(clipFolder, { recursive: true })
    const finalPath = join(clipFolder, `${base}.mp4`)
    const tempPath = join(clipFolder, `.render-${built.clip.id}-${Date.now()}.mp4`)
    const durationMs = Math.max(1, built.props.clipEndMs - built.props.clipStartMs)
    const videoBitrate = exportBitrateFor(
      built.outputWidth,
      built.outputHeight,
      this.deps.settings.get().exportQuality
    )
    const neededBytes = Math.ceil((videoBitrate / 8) * (durationMs / 1000) * 1.2) + 10 * 1024 * 1024
    await ensureFreeSpace(outputFolder, neededBytes, 100 * 1024 * 1024)
    const jobId = this.deps.jobs.start(
      'studio.export',
      async (context) => {
        await this.renderClip({
          projectId,
          project,
          clipId,
          finalPath,
          tempPath,
          built,
          videoBitrate,
          durationMs,
          context
        })
      },
      { heavy: true }
    )
    return { jobId, clipId }
  }

  async startAll(projectId: string, all = false): Promise<ExportStartResult[]> {
    const state = await this.deps.studio.getState(projectId)
    const selected = all ? state.clips : state.clips.filter((clip) => clip.selected)
    const results: ExportStartResult[] = []
    for (const clip of selected) {
      results.push(await this.start(projectId, clip.id))
    }
    return results
  }

  async openOutputFolder(projectId: string): Promise<{ opened: boolean; path: string }> {
    const folder = await this.outputFolderFor(projectId)
    const error = await shell.openPath(folder)
    if (error) throw new AppError('OPEN_FOLDER_FAILED', error)
    return { opened: true, path: folder }
  }

  async openExport(
    projectId: string,
    clipId: string,
    reveal = false
  ): Promise<{ opened: boolean; path: string }> {
    const project = await this.deps.projects.get(projectId)
    const manifestFile = join(this.outputFolder(project), 'exports.json')
    const records = await this.readManifest(manifestFile)
    const record = records.find((entry) => entry.clipId === clipId)
    if (!record) throw new AppError('EXPORT_NOT_FOUND', 'That export was not found')
    if (reveal) {
      shell.showItemInFolder(record.file)
    } else {
      const error = await shell.openPath(record.file)
      if (error) throw new AppError('OPEN_EXPORT_FAILED', error)
    }
    return { opened: true, path: record.file }
  }

  async outputFolderFor(projectId: string): Promise<string> {
    const project = await this.deps.projects.get(projectId)
    const folder = this.outputFolder(project)
    await mkdir(folder, { recursive: true })
    return folder
  }

  private async renderClip(input: {
    projectId: string
    project: Project
    clipId: string
    finalPath: string
    tempPath: string
    built: Awaited<ReturnType<StudioService['buildComposition']>>
    videoBitrate: number
    durationMs: number
    context: JobContext
  }): Promise<void> {
    const { context } = input
    context.reportProgress(0.01, { stage: 'Preparing' })
    context.log(
      `Rendering ${input.built.clip.clip.topic} · ${input.built.outputWidth}×${input.built.outputHeight} · ${input.built.edits.format.framing}`
    )
    try {
      context.reportProgress(0.02, { stage: 'Bundling' })
      const bundleDir = await this.prepareBundle()
      context.reportProgress(0.05, { stage: 'Rendering' })
      const result = await this.runWorker(
        {
          type: 'render',
          entryPoint: join(this.deps.appPath, 'src', 'remotion', 'index.ts'),
          appPath: this.deps.appPath,
          bundleDir,
          browserRoot: this.deps.browserRoot ?? null,
          compositorDir: this.deps.compositorDir ?? null,
          compositionId: 'ClipComposition',
          inputProps: input.built.props,
          outputLocation: input.tempPath,
          concurrency: this.deps.settings.get().renderConcurrency,
          videoBitrate: input.videoBitrate
        },
        context
      )
      await rename(input.tempPath, input.finalPath)
      await this.writeCaptionFile(input.projectId, input.clipId, input.finalPath)
      const sizeBytes = await stat(input.finalPath).then((entry) => entry.size)
      const probe = await probeMedia(input.finalPath, this.deps.userDataDir)
      const warnings = verifyExportProbe(probe, {
        durationMs: input.durationMs,
        width: input.built.outputWidth,
        height: input.built.outputHeight,
        fps: input.built.props.fps
      })
      for (const warning of warnings) context.log(`[warning] ${warning}`)
      const record: ExportRecord = {
        clipId: input.clipId,
        file: input.finalPath,
        sizeBytes,
        durationMs: Math.round((result.durationInFrames / result.fps) * 1000),
        width: result.width,
        height: result.height,
        aspect: input.built.edits.format.aspect,
        framing: input.built.edits.format.framing,
        presetId: input.built.edits.presetId,
        watermarkProfileId: input.built.edits.watermarkProfileId,
        watermarkName: input.built.watermarkName,
        encoder: result.encoder,
        renderMs: result.renderMs,
        createdAt: new Date().toISOString(),
        hash: input.built.hash
      }
      const manifestFile = join(this.outputFolder(input.project), 'exports.json')
      const existing = await this.readManifest(manifestFile)
      const next = existing.filter((entry) => entry.clipId !== input.clipId)
      next.push(record)
      await writeJsonAtomic(manifestFile, { exports: next })
      context.log(
        `Exported ${formatBytes(sizeBytes)} in ${(result.renderMs / 1000).toFixed(2)} s · ${result.encoder} · ${
          result.bundleCached ? 'warm bundle' : `cold bundle ${result.bundleMs} ms`
        }`
      )
      context.reportProgress(1, { stage: 'Done' })
    } finally {
      await rm(input.tempPath, { force: true }).catch(() => undefined)
    }
  }

  private async writeCaptionFile(
    projectId: string,
    clipId: string,
    finalPath: string
  ): Promise<void> {
    const recordFile = join(
      this.deps.settings.get().workspaceDir,
      projectId,
      'captions',
      `${clipId}.json`
    )
    try {
      const record = CaptionsRecordSchema.parse(JSON.parse(await readFile(recordFile, 'utf8')))
      await writeFile(captionFileName(finalPath), captionsMarkdown(record.current), 'utf8')
    } catch {
      // Captions are optional; the export still succeeds without them.
    }
  }

  private runWorker(payload: Record<string, unknown>, context: JobContext): Promise<WorkerDone> {
    return new Promise((resolve, reject) => {
      const worker: UtilityProcess = utilityProcess.fork(
        this.deps.workerPath ?? join(this.deps.appPath, 'src', 'render-worker', 'index.mjs'),
        [],
        { serviceName: 'ClipForge Remotion Render' }
      )
      let settled = false
      let cancelled = false
      let lastProgressLog = 0
      let lastProgressEmit = 0
      const terminate = (): void => {
        try {
          worker.kill()
        } catch {
          // Already gone.
        }
      }
      const fail = (error: Error): void => {
        if (settled) return
        settled = true
        context.signal.removeEventListener('abort', onAbort)
        terminate()
        reject(error)
      }
      const finish = (result: WorkerDone): void => {
        if (settled) return
        settled = true
        context.signal.removeEventListener('abort', onAbort)
        terminate()
        resolve(result)
      }
      const onAbort = (): void => {
        cancelled = true
        worker.postMessage({ type: 'cancel' })
        setTimeout(() => {
          if (!settled) worker.kill()
        }, 3_000)
        fail(new Error('Job cancelled'))
      }
      context.signal.addEventListener('abort', onAbort, { once: true })
      worker.on('message', (message: WorkerMessage) => {
        if (message.type === 'log' && message.line) context.log(message.line)
        else if (message.type === 'progress') {
          const progress = Math.max(0, Math.min(1, message.progress ?? 0))
          const now = Date.now()
          if (now - lastProgressEmit >= 250 || progress >= 1) {
            lastProgressEmit = now
            context.reportProgress(progress, {
              stage: (message.encodedFrames ?? 0) > 0 ? 'Encoding' : 'Rendering',
              renderedFrames: message.renderedFrames,
              encodedFrames: message.encodedFrames,
              etaMs: message.etaMs
            })
          }
          if (
            message.etaMs !== null &&
            message.etaMs !== undefined &&
            Date.now() - lastProgressLog >= 1_000
          ) {
            lastProgressLog = Date.now()
            context.log(
              `Render ${Math.round((message.progress ?? 0) * 100)}% · ${message.renderedFrames ?? 0} frames rendered · ETA ${Math.ceil(
                message.etaMs / 1000
              )} s`
            )
          }
        } else if (message.type === 'done' && message.result) finish(message.result)
        else if (message.type === 'error') {
          if (!cancelled) fail(new AppError('RENDER_FAILED', message.message ?? 'Render failed'))
        }
      })
      worker.on('exit', (code) => {
        if (!settled && !cancelled) {
          fail(new AppError('RENDER_FAILED', `Render worker exited with code ${code}`))
        }
      })
      worker.postMessage(payload)
    })
  }

  private async prepareBundle(): Promise<string> {
    if (this.deps.bundleDirOverride) return this.deps.bundleDirOverride
    const entries: BundleEntry[] = []
    const root = this.deps.appPath
    await readTree(join(root, 'src', 'remotion'), root, entries)
    await readTree(join(root, 'src', 'shared'), root, entries)
    const hash = bundleHash(entries)
    const bundleRoot = join(this.deps.userDataDir, 'remotion-bundle')
    const bundleDir = join(bundleRoot, hash)
    await mkdir(bundleRoot, { recursive: true })
    const names = await readdir(bundleRoot).catch(() => [] as string[])
    for (const name of names) {
      if (name !== hash) {
        await rm(join(bundleRoot, name), { recursive: true, force: true }).catch(() => undefined)
      }
    }
    return bundleDir
  }

  private outputFolder(project: Project): string {
    return join(this.deps.settings.get().outputDir, slugifyName(project.name, 60))
  }

  private async readManifest(file: string): Promise<ExportRecord[]> {
    try {
      return ExportManifestSchema.parse(JSON.parse(await readFile(file, 'utf8'))).exports
    } catch {
      return []
    }
  }
}
