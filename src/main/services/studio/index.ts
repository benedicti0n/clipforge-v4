import { mkdir, readFile, readdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { nanoid } from 'nanoid'
import { AppError } from '@shared/errors'
import { BUILTIN_CAPTION_PRESETS } from '@video/presets'
import {
  CaptionPresetSchema,
  CutsFileSchema,
  ClipEditsSchema,
  ClipEditsPatchSchema,
  DEFAULT_CAPTION_PRESET_ID,
  DEFAULT_FORMAT,
  ExportManifestSchema,
  mergeCaptionStyle,
  type CaptionPreset,
  type CaptionPresetInput,
  type ClipCompositionProps,
  type ClipEdits,
  type ClipEditsPatch,
  type CutsFile,
  type ExportRecord,
  type StudioClip,
  type StudioCutResult,
  type StudioState
} from '@shared/schemas/studio'
import type { Project } from '@shared/schemas/project'
import { parseTimestamp } from '@shared/time'
import { WordSchema, type Word } from '@shared/schemas/transcription'
import { clampTrim, cutHash, isCutStale } from '@shared/studio/cut'
import { wordsForClip, wordsForTrim } from '@shared/studio/captions'
import { chooseVideoSource } from '@shared/studio/sync'
import { exportStateHash, outputSizeFor, slugifyName } from '@shared/export'
import type { JobContext, JobManager } from '../../jobs/job-manager'
import { writeJsonAtomic } from '../../stores/json-file'
import type { ProjectStore } from '../../stores/project-store'
import type { SettingsStore } from '../../stores/settings-store'
import type { ClipsService } from '../clips'
import type { CutterService } from '../cutter'
import type { WatermarkStore } from '../watermark'

export interface StudioServiceDeps {
  userDataDir: string
  settings: SettingsStore
  projects: ProjectStore
  clips: ClipsService
  cutter: CutterService
  jobs: JobManager
  presetsDir: string
  watermarks: WatermarkStore
  mediaUrl: (absolutePath: string) => string
}

interface CutTarget {
  clipId: string
  clipIndex: number
  paddingSec: number
}

function emptyCuts(): CutsFile {
  return { clips: {}, errors: {}, updatedAt: new Date().toISOString() }
}

function clipTimes(clip: { startTime: string; endTime: string }): {
  startMs: number
  endMs: number
} {
  return { startMs: parseTimestamp(clip.startTime), endMs: parseTimestamp(clip.endTime) }
}

function validClipId(id: string): boolean {
  return /^[A-Za-z0-9_-]{1,80}$/.test(id)
}

export class StudioService {
  constructor(private readonly deps: StudioServiceDeps) {}

  async getState(projectId: string): Promise<StudioState> {
    const project = await this.deps.projects.get(projectId)
    const clipsState = await this.deps.clips.getState(projectId)
    const cuts = await this.readCuts(projectId)
    const presets = await this.listPresets()
    const watermarkProfiles = await this.deps.watermarks.listProfiles()
    const configuredWatermark = this.deps.settings.get().defaultWatermarkProfileId
    const defaultWatermarkProfileId = watermarkProfiles.some(
      (profile) => profile.id === configuredWatermark
    )
      ? configuredWatermark
      : null
    const defaultPresetId = this.resolveDefaultPresetId(presets)
    const edits = await this.ensureDefaultEdits(
      project,
      clipsState,
      defaultPresetId,
      watermarkProfiles,
      defaultWatermarkProfileId
    )
    const paddingSec = this.deps.settings.get().cutPaddingSec
    const itemsById = new Map(clipsState.meta.items.map((item) => [item.id, item]))
    const allWords = await this.readWords(project)
    const exportRecords = await this.readExportManifest(project)

    const clips: StudioClip[] = clipsState.clips.map((clip, index) => {
      const item = itemsById.get(clipsState.meta.items[index]?.id ?? `clip-${index + 1}`)
      const id = item?.id ?? `clip-${index + 1}`
      const { startMs, endMs } = clipTimes(clip)
      const cut = cuts.clips[id] ?? null
      const error = cuts.errors[id] ?? null
      let cutState: StudioClip['cutState'] = 'missing'
      if (error) cutState = 'error'
      else if (cut) cutState = isCutStale(cut, startMs, endMs, paddingSec) ? 'stale' : 'ready'
      const studioWords = wordsForClip(allWords, startMs, endMs).map((word, wordIndex) => ({
        ...word,
        index: wordIndex
      }))
      const edit = edits[id] ?? null
      const preset = edit
        ? (presets.find((entry) => entry.id === edit.presetId) ??
          presets.find((entry) => entry.id === defaultPresetId) ??
          presets[0] ??
          null)
        : null
      const currentHash = edit
        ? exportStateHash({
            clipId: id,
            clipStartMs: startMs,
            clipEndMs: endMs,
            cutHash: cut?.hash ?? '',
            presetId: edit.presetId,
            presetStyle: preset?.style ?? null,
            styleOverrides: edit.styleOverrides,
            textOverrides: edit.textOverrides,
            trim: edit.trim,
            format: edit.format,
            watermark: edit.watermark,
            watermarkEnabled: edit.watermarkEnabled,
            words: studioWords,
            fps: project.source?.fps ?? 30
          })
        : ''
      const exportRecord = exportRecords.find((record) => record.clipId === id) ?? null
      return {
        id,
        index,
        selected: item?.selected ?? true,
        clip,
        words: studioWords,
        cut,
        cutState,
        cutError: error,
        thumbnailPath: cut?.thumbnailPath ?? null,
        exportRecord,
        exportStale: Boolean(exportRecord && exportRecord.hash !== currentHash)
      }
    })

    const state: StudioState = {
      clips,
      edits,
      presets,
      defaultPresetId,
      paddingSec,
      watermarkProfiles,
      defaultWatermarkProfileId,
      exports: exportRecords
    }
    await this.markDoneIfReady(projectId, project, state, cuts)
    return state
  }

  async ensureCuts(projectId: string): Promise<StudioCutResult> {
    const project = await this.deps.projects.get(projectId)
    const clipsState = await this.deps.clips.getState(projectId)
    const cuts = await this.readCuts(projectId)
    const paddingSec = this.deps.settings.get().cutPaddingSec
    const targets: CutTarget[] = []
    clipsState.clips.forEach((clip, index) => {
      const item = clipsState.meta.items[index]
      if (item && !item.selected) return
      const id = item?.id ?? `clip-${index + 1}`
      const { startMs, endMs } = clipTimes(clip)
      const cut = cuts.clips[id] ?? null
      if (!cut || isCutStale(cut, startMs, endMs, paddingSec) || cuts.errors[id]) {
        targets.push({ clipId: id, clipIndex: index, paddingSec })
      }
    })
    if (targets.length === 0) return { jobId: null }
    const presets = await this.listPresets()
    const watermarkProfiles = await this.deps.watermarks.listProfiles()
    const configuredWatermark = this.deps.settings.get().defaultWatermarkProfileId
    const defaultWatermarkProfileId = watermarkProfiles.some(
      (profile) => profile.id === configuredWatermark
    )
      ? configuredWatermark
      : null
    await this.ensureDefaultEdits(
      project,
      clipsState,
      this.resolveDefaultPresetId(presets),
      watermarkProfiles,
      defaultWatermarkProfileId
    )
    return this.startJob(projectId, targets)
  }

  async recut(projectId: string, clipId: string, paddingSec?: number): Promise<StudioCutResult> {
    if (!validClipId(clipId)) throw new AppError('INVALID_CLIP_ID', 'Invalid clip id')
    const clipsState = await this.deps.clips.getState(projectId)
    const index = clipsState.meta.items.findIndex((item) => item.id === clipId)
    if (index < 0)
      throw new AppError('CLIP_NOT_FOUND', 'That clip is not in the current clips file')
    const padding = Math.max(0, paddingSec ?? this.deps.settings.get().cutPaddingSec)
    return this.startJob(projectId, [{ clipId, clipIndex: index, paddingSec: padding }])
  }

  async saveEdits(projectId: string, clipId: string, patch: ClipEditsPatch): Promise<ClipEdits> {
    if (!validClipId(clipId)) throw new AppError('INVALID_CLIP_ID', 'Invalid clip id')
    const parsed = ClipEditsPatchSchema.parse(patch)
    const project = await this.deps.projects.get(projectId)
    const clipsState = await this.deps.clips.getState(projectId)
    const index = clipsState.meta.items.findIndex((item) => item.id === clipId)
    const clip = clipsState.clips[index]
    if (!clip) throw new AppError('CLIP_NOT_FOUND', 'That clip is not in the current clips file')
    const cuts = await this.readCuts(projectId)
    const cut = cuts.clips[clipId] ?? null
    const { startMs, endMs } = clipTimes(clip)
    const existing =
      (await this.readEdits(projectId, clipId)) ??
      this.defaultEdits(
        clipId,
        this.resolveDefaultPresetId(await this.listPresets()),
        await this.deps.watermarks.listProfiles(),
        this.deps.settings.get().defaultWatermarkProfileId
      )
    const presets = await this.listPresets()
    const requestedPresetId = parsed.presetId ?? existing.presetId
    const presetId = presets.some((preset) => preset.id === requestedPresetId)
      ? requestedPresetId
      : this.resolveDefaultPresetId(presets)
    const trim =
      parsed.trim === undefined
        ? existing.trim
        : parsed.trim === null
          ? null
          : clampTrim(
              parsed.trim.startMs,
              parsed.trim.endMs,
              cut?.cutStartMs ?? startMs,
              cut?.cutEndMs ?? endMs
            )
    const watermarkProfiles = await this.deps.watermarks.listProfiles()
    let watermark = parsed.watermark !== undefined ? parsed.watermark : existing.watermark
    const watermarkProfileId =
      parsed.watermarkProfileId !== undefined
        ? parsed.watermarkProfileId
        : existing.watermarkProfileId
    if (parsed.watermarkProfileId !== undefined && parsed.watermark === undefined) {
      const profile = watermarkProfiles.find((entry) => entry.id === parsed.watermarkProfileId)
      watermark = profile && profile.config.type !== 'none' ? profile.config : null
    }
    const next: ClipEdits = {
      ...existing,
      presetId,
      styleOverrides: parsed.styleOverrides ?? existing.styleOverrides,
      textOverrides: parsed.textOverrides ?? existing.textOverrides,
      trim,
      format: parsed.format ?? existing.format,
      watermark,
      watermarkProfileId,
      watermarkEnabled: parsed.watermarkEnabled ?? existing.watermarkEnabled,
      updatedAt: new Date().toISOString()
    }
    const validated = ClipEditsSchema.parse(next)
    await this.writeEdits(projectId, validated)
    await this.markDoneIfReady(projectId, project)
    return validated
  }

  async buildComposition(
    projectId: string,
    clipId: string
  ): Promise<{
    props: ClipCompositionProps
    clip: StudioClip
    edits: ClipEdits
    preset: CaptionPreset
    cut: StudioClip['cut']
    outputWidth: number
    outputHeight: number
    watermarkName: string | null
    hash: string
  }> {
    const project = await this.deps.projects.get(projectId)
    const source = project.source
    if (!source) throw new AppError('NO_SOURCE', 'Add a source video first')
    const state = await this.getState(projectId)
    const clip = state.clips.find((entry) => entry.id === clipId)
    if (!clip) throw new AppError('CLIP_NOT_FOUND', 'That clip is not in the current clips file')
    const edits = state.edits[clipId]
    if (!edits) throw new AppError('EDITS_NOT_FOUND', 'Clip edits were not found')
    const preset =
      state.presets.find((entry) => entry.id === edits.presetId) ??
      state.presets.find((entry) => entry.id === state.defaultPresetId) ??
      state.presets[0]
    if (!preset) throw new AppError('PRESET_NOT_FOUND', 'No caption preset is available')
    const clipStartMs = parseTimestamp(clip.clip.startTime)
    const clipEndMs = parseTimestamp(clip.clip.endTime)
    const trim = edits.trim ?? { startMs: clipStartMs, endMs: clipEndMs }
    const fps = source.fps || 30
    const output = outputSizeFor(
      edits.format.aspect,
      source.width,
      source.height,
      edits.format.matchSource
    )
    const rawWatermark = edits.watermarkEnabled ? edits.watermark : null
    const watermark = rawWatermark
      ? {
          ...rawWatermark,
          imagePath: rawWatermark.imagePath ? this.deps.mediaUrl(rawWatermark.imagePath) : null
        }
      : null
    const sourceUrl = this.deps.mediaUrl(source.path)
    const cutUrl = clip.cut ? this.deps.mediaUrl(clip.cut.path) : null
    const video = chooseVideoSource({
      sourceUrl: `${sourceUrl}${sourceUrl.includes('?') ? '&' : '?'}v=${encodeURIComponent(
        project.updatedAt
      )}`,
      sourceCodec: source.videoCodec ?? null,
      cutUrl: cutUrl
        ? `${cutUrl}${cutUrl.includes('?') ? '&' : '?'}v=${encodeURIComponent(clip.cut!.createdAt)}`
        : null,
      cutStartMs: clip.cut?.cutStartMs ?? clipStartMs,
      cutMode: clip.cut?.mode ?? null,
      clipStartMs: trim.startMs
    })
    const props: ClipCompositionProps = {
      videoSrc: video.videoSrc,
      fps,
      width: output.width,
      height: output.height,
      sourceWidth: source.width,
      sourceHeight: source.height,
      cutStartMs: video.cutStartMs,
      clipStartMs: trim.startMs,
      clipEndMs: trim.endMs,
      words: wordsForTrim(clip.words, clipStartMs, trim.startMs, trim.endMs),
      caption: mergeCaptionStyle(preset.style, edits.styleOverrides),
      captionOverrides: { style: {}, text: edits.textOverrides },
      watermark,
      format: edits.format
    }
    const hash = exportStateHash({
      clipId,
      clipStartMs,
      clipEndMs,
      cutHash: clip.cut?.hash ?? 'none',
      presetId: edits.presetId,
      presetStyle: preset.style,
      styleOverrides: edits.styleOverrides,
      textOverrides: edits.textOverrides,
      trim: edits.trim,
      format: edits.format,
      watermark: edits.watermark,
      watermarkEnabled: edits.watermarkEnabled,
      words: clip.words,
      fps
    })
    return {
      props,
      clip,
      edits,
      preset,
      cut: clip.cut,
      outputWidth: output.width,
      outputHeight: output.height,
      watermarkName: edits.watermarkProfileId
        ? (state.watermarkProfiles.find((entry) => entry.id === edits.watermarkProfileId)?.name ??
          null)
        : null,
      hash
    }
  }

  async savePreset(input: CaptionPresetInput): Promise<CaptionPreset> {
    if (input.id && BUILTIN_CAPTION_PRESETS.some((preset) => preset.id === input.id)) {
      throw new AppError('PRESET_READ_ONLY', 'Built-in caption presets are read-only')
    }
    const id = input.id ?? `custom-${nanoid(8)}`
    if (!id.startsWith('custom-') || !validClipId(id)) {
      throw new AppError('INVALID_PRESET_ID', 'Invalid custom preset id')
    }
    const preset = CaptionPresetSchema.parse({
      id,
      name: input.name.trim(),
      builtin: false,
      style: input.style
    })
    await mkdir(this.deps.presetsDir, { recursive: true })
    await writeJsonAtomic(join(this.deps.presetsDir, `${id}.json`), preset)
    return preset
  }

  async deletePreset(id: string): Promise<CaptionPreset[]> {
    if (!id.startsWith('custom-')) {
      throw new AppError('PRESET_READ_ONLY', 'Built-in caption presets cannot be deleted')
    }
    if (!validClipId(id)) throw new AppError('INVALID_PRESET_ID', 'Invalid preset id')
    await rm(join(this.deps.presetsDir, `${id}.json`), { force: true })
    if (this.deps.settings.get().defaultCaptionPresetId === id) {
      await this.deps.settings.update({ defaultCaptionPresetId: DEFAULT_CAPTION_PRESET_ID })
    }
    return this.listPresets()
  }

  async setDefaultPreset(id: string): Promise<CaptionPreset[]> {
    const presets = await this.listPresets()
    if (!presets.some((preset) => preset.id === id)) {
      throw new AppError('PRESET_NOT_FOUND', 'That caption preset was not found')
    }
    await this.deps.settings.update({ defaultCaptionPresetId: id })
    return presets
  }

  async listPresets(): Promise<CaptionPreset[]> {
    const custom: CaptionPreset[] = []
    const names = await readdir(this.deps.presetsDir).catch(() => [] as string[])
    for (const name of names.filter((entry) => entry.endsWith('.json'))) {
      try {
        const parsed = CaptionPresetSchema.parse(
          JSON.parse(await readFile(join(this.deps.presetsDir, name), 'utf8'))
        )
        if (!parsed.builtin && parsed.id.startsWith('custom-')) custom.push(parsed)
      } catch {
        // Ignore invalid custom presets; the user can delete the file manually.
      }
    }
    custom.sort((a, b) => a.name.localeCompare(b.name))
    return [...BUILTIN_CAPTION_PRESETS, ...custom]
  }

  private resolveDefaultPresetId(presets: CaptionPreset[]): string {
    const configured = this.deps.settings.get().defaultCaptionPresetId
    return presets.some((preset) => preset.id === configured)
      ? configured
      : DEFAULT_CAPTION_PRESET_ID
  }

  private defaultEdits(
    clipId: string,
    presetId: string,
    watermarkProfiles: Awaited<ReturnType<WatermarkStore['listProfiles']>>,
    defaultWatermarkProfileId: string | null
  ): ClipEdits {
    const profile = watermarkProfiles.find((entry) => entry.id === defaultWatermarkProfileId)
    return {
      clipId,
      presetId,
      styleOverrides: {},
      textOverrides: {},
      trim: null,
      format: DEFAULT_FORMAT,
      watermark: profile && profile.config.type !== 'none' ? profile.config : null,
      watermarkProfileId: profile?.id ?? null,
      watermarkEnabled: true,
      updatedAt: new Date().toISOString()
    }
  }

  private async ensureDefaultEdits(
    project: Project,
    clipsState: Awaited<ReturnType<ClipsService['getState']>>,
    defaultPresetId: string,
    watermarkProfiles: Awaited<ReturnType<WatermarkStore['listProfiles']>>,
    defaultWatermarkProfileId: string | null
  ): Promise<Record<string, ClipEdits>> {
    const edits: Record<string, ClipEdits> = {}
    for (const [index] of clipsState.clips.entries()) {
      const item = clipsState.meta.items[index]
      if (item && !item.selected) continue
      const id = item?.id ?? `clip-${index + 1}`
      if (!validClipId(id)) continue
      const existing = await this.readEdits(project.id, id)
      if (existing) {
        edits[id] = existing
        continue
      }
      const created = this.defaultEdits(
        id,
        defaultPresetId,
        watermarkProfiles,
        defaultWatermarkProfileId
      )
      const validated = ClipEditsSchema.parse(created)
      await this.writeEdits(project.id, validated)
      edits[id] = validated
    }
    return edits
  }

  private startJob(projectId: string, targets: CutTarget[]): StudioCutResult {
    const jobId = this.deps.jobs.start(
      'studio.cut',
      (context) => this.runCuts(projectId, targets, context),
      { heavy: true }
    )
    return { jobId }
  }

  private async runCuts(
    projectId: string,
    targets: CutTarget[],
    context: JobContext
  ): Promise<void> {
    const project = await this.deps.projects.get(projectId)
    const source = project.source
    if (!source) throw new AppError('NO_SOURCE', 'Add a source video first')
    const clipsState = await this.deps.clips.getState(projectId)
    const cuts = await this.readCuts(projectId)
    let failures = 0

    for (const [position, target] of targets.entries()) {
      if (context.signal.aborted) throw new Error('Job cancelled')
      const index = target.clipIndex
      const clip = clipsState.clips[index]
      if (!clip) continue
      const item = clipsState.meta.items[index]
      const id = item?.id ?? target.clipId
      const { startMs, endMs } = clipTimes(clip)
      delete cuts.errors[id]
      await this.writeCuts(projectId, cuts)
      context.reportProgress(position / targets.length)
      context.log(
        `Cutting clip ${index + 1}/${clipsState.clips.length} · ${clip.topic || 'Untitled'}`
      )
      try {
        const cut = await this.deps.cutter.cutClip(
          {
            projectId,
            clipId: id,
            clipIndex: index,
            clipStartMs: startMs,
            clipEndMs: endMs,
            topic: clip.topic,
            sourcePath: source.path,
            sourceDurationMs: source.durationMs,
            fps: source.fps || 30,
            videoCodec: source.videoCodec ?? 'h264',
            sourceBitrate: source.bitrate ?? null,
            paddingSec: target.paddingSec,
            forceReencode: false
          },
          context
        )
        cuts.clips[id] = {
          ...cut,
          hash: cutHash(startMs, endMs, target.paddingSec)
        }
        cuts.updatedAt = new Date().toISOString()
        await this.writeCuts(projectId, cuts)
        context.log(
          `Clip ${index + 1} ready · ${cut.mode} · ${(cut.sizeBytes / 1024 / 1024).toFixed(2)} MB`
        )
      } catch (error) {
        if (context.signal.aborted) throw new Error('Job cancelled', { cause: error })
        failures += 1
        const message = error instanceof Error ? error.message : String(error)
        cuts.errors[id] = message
        cuts.updatedAt = new Date().toISOString()
        await this.writeCuts(projectId, cuts)
        context.log(`[error] Clip ${index + 1}: ${message}`)
      }
      context.reportProgress((position + 1) / targets.length)
    }

    await this.markDoneIfReady(projectId)
    if (failures > 0) {
      throw new AppError(
        'CUT_FAILED',
        `${failures} of ${targets.length} clip${targets.length === 1 ? '' : 's'} failed to cut`
      )
    }
    context.reportProgress(1)
    context.log(`All ${targets.length} clip${targets.length === 1 ? '' : 's'} cut.`)
  }

  private async markDoneIfReady(
    projectId: string,
    projectArg?: Project,
    stateArg?: StudioState,
    cutsArg?: CutsFile
  ): Promise<void> {
    const project = projectArg ?? (await this.deps.projects.get(projectId))
    if (project.steps.studio === 'done') return
    const state = stateArg ?? (await this.getState(projectId))
    if (state.clips.length === 0) return
    const selected = state.clips.filter((clip) => clip.selected)
    if (selected.length === 0) return
    const cuts = cutsArg ?? (await this.readCuts(projectId))
    const edits = state.edits
    const ready = selected.every(
      (clip) =>
        clip.cut &&
        !cuts.errors[clip.id] &&
        !isCutStale(
          clip.cut,
          parseTimestamp(clip.clip.startTime),
          parseTimestamp(clip.clip.endTime),
          state.paddingSec
        ) &&
        edits[clip.id]
    )
    if (ready) {
      await this.deps.projects.setStepStatus(projectId, 'studio', 'done')
    }
  }

  private async readExportManifest(project: Project): Promise<ExportRecord[]> {
    const file = join(this.deps.settings.get().outputDir, slugifyName(project.name), 'exports.json')
    try {
      return ExportManifestSchema.parse(JSON.parse(await readFile(file, 'utf8'))).exports
    } catch {
      return []
    }
  }

  private async readWords(project: Project): Promise<Word[]> {
    const path = project.transcription?.wordsPath
    if (!path) return []
    try {
      return WordSchema.array().parse(JSON.parse(await readFile(path, 'utf8')))
    } catch {
      return []
    }
  }

  private async readCuts(projectId: string): Promise<CutsFile> {
    try {
      return CutsFileSchema.parse(
        JSON.parse(await readFile(join(this.projectDir(projectId), 'clips', 'cuts.json'), 'utf8'))
      )
    } catch {
      return emptyCuts()
    }
  }

  private async writeCuts(projectId: string, cuts: CutsFile): Promise<void> {
    await writeJsonAtomic(join(this.projectDir(projectId), 'clips', 'cuts.json'), cuts)
  }

  private async readEdits(projectId: string, clipId: string): Promise<ClipEdits | null> {
    if (!validClipId(clipId)) return null
    try {
      return ClipEditsSchema.parse(
        JSON.parse(
          await readFile(
            join(this.projectDir(projectId), 'clips', 'edits', `${clipId}.json`),
            'utf8'
          )
        )
      )
    } catch {
      return null
    }
  }

  private async writeEdits(projectId: string, edits: ClipEdits): Promise<void> {
    await writeJsonAtomic(
      join(this.projectDir(projectId), 'clips', 'edits', `${edits.clipId}.json`),
      edits
    )
  }

  private projectDir(projectId: string): string {
    return join(this.deps.settings.get().workspaceDir, projectId)
  }
}
