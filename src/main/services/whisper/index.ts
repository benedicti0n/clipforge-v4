import { access, mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises'
import { extname, join } from 'node:path'
import { nanoid } from 'nanoid'
import { z } from 'zod'
import { downloadWhisperModel } from '@remotion/install-whisper-cpp'
import { AppError } from '@shared/errors'
import type { Project } from '@shared/schemas/project'
import {
  WHISPER_CPP_VERSION,
  WHISPER_INSTALL_MARGIN_BYTES,
  WHISPER_MODELS,
  WordSchema,
  type TranscriptionOutput,
  type WhisperLanguage,
  type WhisperModel,
  type WhisperModelInfo,
  type WhisperState
} from '@shared/schemas/transcription'
import {
  approximateWordsFromSrt,
  groupWordsIntoSegments,
  normalizeSrtEntries,
  segmentsToSrtEntries,
  segmentsToTxt,
  srtEntriesToSegments
} from '@shared/transcript'
import { downloadFraction, downloadStatus, verifiedModelSize } from '@shared/whisper-download'
import { parseSrt, serializeSrt } from '@shared/srt'
import { writeJsonAtomic } from '../../stores/json-file'
import type { ProjectStore } from '../../stores/project-store'
import type { SettingsStore } from '../../stores/settings-store'
import { findBinary } from '../binaries'
import { ensureFreeSpace } from '../disk'
import type { JobContext, JobManager } from '../../jobs/job-manager'
import { runProcess } from '../process'

const WhisperResultSchema = z.object({
  language: z.string().optional(),
  systeminfo: z.string().optional(),
  approximate: z.boolean().optional(),
  words: z.array(WordSchema)
})

export interface WhisperServiceDeps {
  userDataDir: string
  appPath: string
  scriptsDir?: string
  settings: SettingsStore
  projects: ProjectStore
  jobs: JobManager
}

export interface TranscribeOptions {
  model: WhisperModel
  language: WhisperLanguage
  disableGpu?: boolean
}

function pathExists(path: string): Promise<boolean> {
  return access(path)
    .then(() => true)
    .catch(() => false)
}

async function writeTextAtomic(file: string, text: string): Promise<void> {
  const temporary = `${file}.${process.pid}.${nanoid(6)}.tmp`
  await writeFile(temporary, text, 'utf8')
  await rename(temporary, file)
}

function slugify(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 80) || 'project'
  )
}

function whisperExecutablePath(whisperPath: string): string {
  return join(whisperPath, 'build', 'bin', 'whisper-cli')
}

export class WhisperService {
  private readonly whisperPath: string
  private readonly modelsFolder: string

  constructor(private readonly deps: WhisperServiceDeps) {
    this.whisperPath = join(deps.userDataDir, 'whisper.cpp')
    this.modelsFolder = join(this.whisperPath, 'models')
  }

  async getEngineStatus(): Promise<WhisperState['engine']> {
    const executablePath = whisperExecutablePath(this.whisperPath)
    return {
      installed: await pathExists(executablePath),
      whisperPath: this.whisperPath,
      executablePath,
      modelsFolder: this.modelsFolder,
      version: WHISPER_CPP_VERSION,
      building: this.deps.jobs.hasPendingJob('whisper.install')
    }
  }

  async getModels(): Promise<WhisperModelInfo[]> {
    return Promise.all(
      WHISPER_MODELS.map(async (model) => {
        const path = join(this.modelsFolder, `ggml-${model.id}.bin`)
        const cached = await stat(path)
          .then((info) => info.isFile() && info.size > 0)
          .catch(() => false)
        return {
          id: model.id,
          label: model.label,
          description: model.description,
          sizeBytes: model.sizeBytes,
          sizeLabel: model.sizeLabel,
          cached,
          path: cached ? path : null,
          recommended: Boolean('recommended' in model && model.recommended)
        }
      })
    )
  }

  async getState(): Promise<WhisperState> {
    return { engine: await this.getEngineStatus(), models: await this.getModels() }
  }

  installEngine(): { jobId: string } {
    const existedBefore = false
    const jobId = this.deps.jobs.start(
      'whisper.install',
      async (context) => {
        const scriptPath = join(
          this.deps.scriptsDir ?? join(this.deps.appPath, 'scripts'),
          'whisper-install.mjs'
        )
        if (!(await pathExists(scriptPath))) {
          throw new AppError('WHISPER_INSTALL_FAILED', `Missing installer script at ${scriptPath}`)
        }
        await ensureFreeSpace(this.deps.userDataDir, WHISPER_INSTALL_MARGIN_BYTES)
        const executable = whisperExecutablePath(this.whisperPath)
        const alreadyThere = await pathExists(this.whisperPath)
        if (alreadyThere && !(await pathExists(executable))) {
          context.log('Removing an incomplete whisper.cpp folder before rebuilding…')
          await rm(this.whisperPath, { recursive: true, force: true })
        }

        const started = performance.now()
        context.log(
          `Installing whisper.cpp v${WHISPER_CPP_VERSION} with the default Metal build. This compiles locally and can take a few minutes.`
        )
        try {
          await runProcess(process.execPath, [scriptPath, this.whisperPath, WHISPER_CPP_VERSION], {
            signal: context.signal,
            env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
            timeoutMs: 30 * 60_000,
            onStdoutLine: (line) => {
              if (!line.includes('__CLIPFORGE_INSTALL_DONE__') && line.trim()) context.log(line)
            },
            onStderrLine: (line) => {
              if (line.trim()) context.log(line)
            }
          })
          if (!(await pathExists(executable))) {
            throw new AppError(
              'WHISPER_INSTALL_FAILED',
              `Build finished but ${executable} is missing`
            )
          }
          context.reportProgress(1)
          context.log(`Whisper engine ready in ${Math.round(performance.now() - started)} ms.`)
        } catch (error) {
          if (!existedBefore) {
            await rm(this.whisperPath, { recursive: true, force: true }).catch(() => undefined)
          }
          throw error
        }
      },
      { heavy: true }
    )
    return { jobId }
  }

  downloadModel(model: WhisperModel): { jobId: string } {
    const info = WHISPER_MODELS.find((candidate) => candidate.id === model)
    if (!info) throw new AppError('INVALID_MODEL', `Unknown Whisper model ${model}`)

    const jobId = this.deps.jobs.start(
      `whisper.model.${model}`,
      async (context) => {
        await mkdir(this.modelsFolder, { recursive: true })
        await ensureFreeSpace(this.modelsFolder, info.sizeBytes)
        const started = performance.now()
        context.log(`Downloading ${info.label} (${info.sizeLabel}) from Hugging Face…`)
        let lastProgressAt = 0
        let lastSampleAt = started
        let lastBytes = 0
        let bytesPerSecond: number | null = null
        const result = await downloadWhisperModel({
          model,
          folder: this.modelsFolder,
          printOutput: false,
          signal: context.signal,
          onProgress: (downloadedBytes, totalBytes) => {
            const now = performance.now()
            const total = totalBytes > 0 ? totalBytes : info.sizeBytes
            if (now - lastProgressAt >= 250) {
              lastProgressAt = now
              context.reportProgress(downloadFraction(downloadedBytes, total))
            }
            if (now - lastSampleAt >= 250) {
              const seconds = (now - lastSampleAt) / 1000
              bytesPerSecond = (downloadedBytes - lastBytes) / seconds
              lastSampleAt = now
              lastBytes = downloadedBytes
              context.log(downloadStatus(downloadedBytes, total, bytesPerSecond))
            }
          }
        })
        const seconds = Math.max(0.001, (performance.now() - started) / 1000)
        const modelPath = join(this.modelsFolder, `ggml-${model}.bin`)
        const sizeBytes = await stat(modelPath)
          .then((entry) => entry.size)
          .catch(() => 0)
        if (!verifiedModelSize(sizeBytes, info.sizeBytes)) {
          throw new AppError(
            'WHISPER_MODEL_INCOMPLETE',
            `Downloaded model size ${sizeBytes} does not match the expected ${info.sizeBytes} bytes`
          )
        }
        if (result.alreadyExisted) {
          context.log(
            `${info.label} was already cached (${(sizeBytes / 1024 ** 2).toFixed(1)} MB).`
          )
        } else {
          context.log(
            `${info.label} downloaded ${(sizeBytes / 1024 ** 2).toFixed(
              1
            )} MB in ${seconds.toFixed(1)} s (${(sizeBytes / 1024 ** 2 / seconds).toFixed(
              1
            )} MB/s).`
          )
        }
        context.reportProgress(1)
      },
      { heavy: true }
    )
    return { jobId }
  }

  async deleteModel(model: WhisperModel): Promise<WhisperState> {
    if (
      this.deps.jobs.hasPendingJob(`whisper.model.${model}`) ||
      this.deps.jobs.hasPendingJob('whisper.transcribe')
    ) {
      throw new AppError('WHISPER_BUSY', 'A Whisper job is using models right now')
    }
    await rm(join(this.modelsFolder, `ggml-${model}.bin`), { force: true })
    const state = await this.getState()
    if (this.deps.settings.get().whisperModel === model) {
      const next = state.models.find((candidate) => candidate.cached)
      await this.deps.settings.update({ whisperModel: next?.id ?? 'base' })
    }
    return state
  }

  async selectModel(model: WhisperModel): Promise<WhisperModelInfo> {
    const models = await this.getModels()
    const info = models.find((candidate) => candidate.id === model)
    if (!info?.cached) throw new AppError('MODEL_NOT_CACHED', 'Download that model first')
    await this.deps.settings.update({ whisperModel: model })
    return info
  }

  async setLanguage(projectId: string, language: WhisperLanguage): Promise<Project> {
    return this.deps.projects.setTranscriptionLanguage(projectId, language)
  }

  async startTranscription(
    projectId: string,
    options: TranscribeOptions
  ): Promise<{ jobId: string }> {
    const project = await this.deps.projects.get(projectId)
    if (!project.source) throw new AppError('NO_SOURCE', 'Add a source video first')
    if (this.deps.jobs.hasPendingJob('whisper.transcribe')) {
      throw new AppError('TRANSCRIPTION_BUSY', 'A transcription is already running')
    }
    const engine = await this.getEngineStatus()
    if (!engine.installed) throw new AppError('WHISPER_MISSING', 'Install the Whisper engine first')
    const models = await this.getModels()
    if (!models.find((model) => model.id === options.model && model.cached)) {
      throw new AppError('MODEL_NOT_CACHED', 'Download the selected model first')
    }

    const jobId = this.deps.jobs.start(
      'whisper.transcribe',
      (context) => this.runTranscription(projectId, options, context),
      { heavy: true }
    )
    return { jobId }
  }

  private async runTranscription(
    projectId: string,
    options: TranscribeOptions,
    context: JobContext
  ): Promise<void> {
    const project = await this.deps.projects.get(projectId)
    if (!project.source) throw new AppError('NO_SOURCE', 'Add a source video first')
    const source = project.source
    const previous = project.transcription
    const runId = nanoid(8)
    const projectDir = join(this.deps.settings.get().workspaceDir, projectId)
    const audioDir = join(projectDir, 'audio')
    const transcriptDir = join(projectDir, 'transcript')
    const audioPath = join(audioDir, `.audio-${runId}.wav`)
    const resultPath = join(transcriptDir, `.words-${runId}.json`)
    await Promise.all([
      mkdir(audioDir, { recursive: true }),
      mkdir(transcriptDir, { recursive: true })
    ])
    const totalStarted = performance.now()

    try {
      const ffmpeg = await findBinary('ffmpeg', this.deps.userDataDir)
      if (!ffmpeg.path) throw new AppError('FFMPEG_MISSING', 'ffmpeg is not installed')
      await ensureFreeSpace(audioDir, Math.ceil((source.durationMs / 1000) * 32 * 1024))

      const audioStarted = performance.now()
      context.log('Extracting 16 kHz mono audio…')
      await runProcess(
        ffmpeg.path,
        [
          '-hide_banner',
          '-loglevel',
          'error',
          '-nostdin',
          '-i',
          source.path,
          '-vn',
          '-ac',
          '1',
          '-ar',
          '16000',
          '-c:a',
          'pcm_s16le',
          '-progress',
          'pipe:1',
          '-nostats',
          '-y',
          audioPath
        ],
        {
          signal: context.signal,
          timeoutMs: 30 * 60_000,
          onStdoutLine: (line) => {
            if (!line.startsWith('out_time_ms=')) return
            const microseconds = Number(line.slice('out_time_ms='.length))
            if (!Number.isFinite(microseconds) || source.durationMs <= 0) return
            const seconds = microseconds / 1_000_000
            context.reportProgress(0.02 + Math.min(1, seconds / (source.durationMs / 1000)) * 0.13)
          }
        }
      )
      const audioMs = Math.round(performance.now() - audioStarted)
      context.log(`Audio extracted in ${audioMs} ms.`)
      context.reportProgress(0.15)

      const whisperStarted = performance.now()
      const scriptPath = join(
        this.deps.scriptsDir ?? join(this.deps.appPath, 'scripts'),
        'whisper-transcribe.mjs'
      )
      if (!(await pathExists(scriptPath))) {
        throw new AppError('WHISPER_INSTALL_FAILED', `Missing transcriber script at ${scriptPath}`)
      }
      const payload = {
        inputPath: audioPath,
        whisperPath: this.whisperPath,
        whisperCppVersion: WHISPER_CPP_VERSION,
        model: options.model,
        modelFolder: this.modelsFolder,
        language: options.language,
        resultPath,
        additionalArgs: options.disableGpu ? [['-t', '4'], ['-ng']] : [['-t', '4']]
      }

      let metalLine: string | null = null
      const handleLine = (line: string): void => {
        if (line.includes('__CLIPFORGE_PROGRESS__:')) {
          const progress = Number(line.split('__CLIPFORGE_PROGRESS__:')[1])
          if (Number.isFinite(progress)) {
            context.reportProgress(0.15 + Math.min(1, Math.max(0, progress)) * 0.75)
          }
          return
        }
        if (!line.trim()) return
        if (/ggml_metal_library_init|using embedded metal/i.test(line)) {
          metalLine = line.trim()
        } else if (
          !metalLine &&
          /ggml_metal_device_init|ggml_metal_init|using Metal|Metal backend|WHISPER_METAL\s*=\s*1/i.test(
            line
          )
        ) {
          metalLine = line.trim()
        }
        context.log(line)
      }

      context.log(
        `Transcribing with ${options.model}${options.disableGpu ? ' (GPU disabled)' : ' on Metal'}…`
      )
      await runProcess(process.execPath, [scriptPath, JSON.stringify(payload)], {
        signal: context.signal,
        env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
        timeoutMs: 4 * 60 * 60_000,
        onStdoutLine: handleLine,
        onStderrLine: handleLine
      })
      const whisperMs = Math.round(performance.now() - whisperStarted)

      const raw = await readFile(resultPath, 'utf8')
      const parsed = WhisperResultSchema.safeParse(JSON.parse(raw))
      if (!parsed.success) {
        throw new AppError('WHISPER_OUTPUT_INVALID', 'whisper.cpp returned unexpected word data')
      }
      if (parsed.data.words.length === 0) {
        throw new AppError('WHISPER_EMPTY', 'whisper.cpp returned no words')
      }
      if (!metalLine && /WHISPER_METAL\s*=\s*1/i.test(parsed.data.systeminfo ?? '')) {
        metalLine = 'systeminfo: WHISPER_METAL = 1'
      }
      if (!metalLine) {
        context.log('Metal backend line was not found in the whisper log.')
      }

      const segments = groupWordsIntoSegments(parsed.data.words)
      const srtPath = join(transcriptDir, 'transcript.srt')
      const txtPath = join(transcriptDir, 'transcript.txt')
      const wordsPath = join(transcriptDir, 'words.json')
      await writeJsonAtomic(wordsPath, parsed.data.words)
      await writeTextAtomic(srtPath, serializeSrt(segmentsToSrtEntries(segments)))
      await writeTextAtomic(txtPath, segmentsToTxt(segments))

      const durationSeconds = source.durationMs / 1000
      const detectedLanguage =
        options.language === 'auto' ? (parsed.data.language ?? 'auto') : options.language
      const realtimeFactor =
        whisperMs > 0 ? Math.round((durationSeconds / (whisperMs / 1000)) * 100) / 100 : 0

      if (!this.deps.settings.get().keepAudio) {
        await rm(audioPath, { force: true })
        context.log('Removed the temporary 16 kHz audio file.')
      } else {
        context.log(`Kept audio at ${audioPath}`)
      }
      await rm(resultPath, { force: true })

      await this.deps.projects.updateTranscription(projectId, {
        model: options.model,
        language: detectedLanguage,
        srtPath,
        wordsPath,
        origin: 'whisper',
        wordCount: parsed.data.words.length,
        elapsedMs: whisperMs,
        realtimeFactor,
        metalLine: metalLine ?? undefined,
        whisperVersion: WHISPER_CPP_VERSION,
        approximate: parsed.data.approximate ?? false
      })
      await this.deps.projects.setStepStatus(projectId, 'transcription', 'done')
      context.reportProgress(1)
      context.log(
        `Transcript ready — ${parsed.data.words.length} words, ${segments.length} lines, ${realtimeFactor}× realtime (whisper ${whisperMs} ms, total ${Math.round(
          performance.now() - totalStarted
        )} ms).`
      )
      if (metalLine) context.log(`Metal check: ${metalLine}`)
    } catch (error) {
      await Promise.all([
        rm(audioPath, { force: true }).catch(() => undefined),
        rm(resultPath, { force: true }).catch(() => undefined),
        rm(join(this.deps.appPath, 'tmp.json'), { force: true }).catch(() => undefined)
      ])
      if (context.signal.aborted) {
        if (!previous) {
          await this.deps.projects
            .setStepStatus(projectId, 'transcription', 'ready')
            .catch(() => undefined)
        }
      } else if (!previous) {
        await this.deps.projects
          .setStepStatus(projectId, 'transcription', 'error')
          .catch(() => undefined)
      }
      throw error
    }
  }

  async getOutput(projectId: string): Promise<TranscriptionOutput> {
    const project = await this.deps.projects.get(projectId)
    const transcription = project.transcription
    if (!transcription) {
      return {
        origin: null,
        approximate: false,
        wordsCount: 0,
        segments: [],
        metalLine: null,
        elapsedMs: null,
        realtimeFactor: null
      }
    }

    let segments = [] as TranscriptionOutput['segments']
    try {
      const srt = await readFile(transcription.srtPath, 'utf8')
      segments = srtEntriesToSegments(parseSrt(srt))
    } catch {
      if (transcription.wordsPath) {
        try {
          const words = z
            .array(WordSchema)
            .parse(JSON.parse(await readFile(transcription.wordsPath, 'utf8')))
          segments = groupWordsIntoSegments(words)
        } catch {
          segments = []
        }
      }
    }

    return {
      origin: transcription.origin,
      approximate: Boolean(transcription.approximate),
      wordsCount: transcription.wordCount ?? 0,
      segments,
      metalLine: transcription.metalLine ?? null,
      elapsedMs: transcription.elapsedMs ?? null,
      realtimeFactor: transcription.realtimeFactor ?? null
    }
  }

  async buildExport(
    projectId: string,
    format: 'txt' | 'srt'
  ): Promise<{ content: string; fileName: string }> {
    const project = await this.deps.projects.get(projectId)
    const transcription = project.transcription
    if (!transcription) throw new AppError('NO_TRANSCRIPT', 'There is no transcript to export')
    const file =
      format === 'srt' ? transcription.srtPath : transcription.srtPath.replace(/\.srt$/, '.txt')
    let content: string
    try {
      content = await readFile(file, 'utf8')
    } catch {
      const words = transcription.wordsPath
        ? z.array(WordSchema).parse(JSON.parse(await readFile(transcription.wordsPath, 'utf8')))
        : []
      content =
        format === 'srt'
          ? serializeSrt(segmentsToSrtEntries(groupWordsIntoSegments(words)))
          : segmentsToTxt(groupWordsIntoSegments(words))
    }
    return { content, fileName: `${slugify(project.name)}-transcript.${format}` }
  }

  /** Writes a transcript generated in the main process (not used for the save dialog path). */
  async writeExport(projectId: string, format: 'txt' | 'srt', destination: string): Promise<void> {
    const { content } = await this.buildExport(projectId, format)
    await writeFile(destination, content, 'utf8')
  }

  async uploadSrt(
    projectId: string,
    filePath: string
  ): Promise<{ project: Project; warnings: string[] }> {
    if (this.deps.jobs.hasPendingJob('whisper.transcribe')) {
      throw new AppError('TRANSCRIPTION_BUSY', 'Cancel the running transcription first')
    }
    if (extname(filePath).toLowerCase() !== '.srt') {
      throw new AppError('INVALID_SRT_FILE', 'Choose an .srt subtitle file')
    }
    const project = await this.deps.projects.get(projectId)
    if (!project.source) throw new AppError('NO_SOURCE', 'Add a source video first')
    let entries
    try {
      entries = parseSrt(await readFile(filePath, 'utf8'))
    } catch (error) {
      throw new AppError(
        'INVALID_SRT',
        `Could not parse that SRT: ${error instanceof Error ? error.message : String(error)}`
      )
    }
    if (entries.length === 0) throw new AppError('INVALID_SRT', 'That SRT contains no subtitles')

    const normalized = normalizeSrtEntries(entries, project.source.durationMs)
    const segments = srtEntriesToSegments(normalized.entries)
    const words = approximateWordsFromSrt(normalized.entries)
    const projectDir = join(this.deps.settings.get().workspaceDir, projectId)
    const transcriptDir = join(projectDir, 'transcript')
    await mkdir(transcriptDir, { recursive: true })
    const srtPath = join(transcriptDir, 'transcript.srt')
    const txtPath = join(transcriptDir, 'transcript.txt')
    const wordsPath = join(transcriptDir, 'words.json')
    await writeTextAtomic(srtPath, serializeSrt(normalized.entries))
    await writeTextAtomic(txtPath, segmentsToTxt(segments))
    await writeJsonAtomic(wordsPath, words)

    await this.deps.projects.updateTranscription(projectId, {
      model: this.deps.settings.get().whisperModel,
      language: project.transcriptionLanguage,
      srtPath,
      wordsPath,
      origin: 'uploaded-srt',
      wordCount: words.length,
      approximate: true
    })
    const done = await this.deps.projects.setStepStatus(projectId, 'transcription', 'done')
    return { project: done, warnings: normalized.warnings }
  }

  async removeTranscription(projectId: string): Promise<Project> {
    if (this.deps.jobs.hasPendingJob('whisper.transcribe')) {
      throw new AppError('TRANSCRIPTION_BUSY', 'Cancel the running transcription first')
    }
    const project = await this.deps.projects.get(projectId)
    const projectDir = join(this.deps.settings.get().workspaceDir, projectId)
    const transcriptDir = join(projectDir, 'transcript')
    const audioDir = join(projectDir, 'audio')
    const transcript = project.transcription
    if (transcript) {
      await Promise.all([
        rm(transcript.srtPath, { force: true }).catch(() => undefined),
        rm(transcript.wordsPath ?? '', { force: true }).catch(() => undefined),
        rm(join(transcriptDir, 'transcript.txt'), { force: true }).catch(() => undefined)
      ])
    }
    const audioFiles = await readdir(audioDir).catch(() => [] as string[])
    for (const name of audioFiles) {
      await rm(join(audioDir, name), { force: true }).catch(() => undefined)
    }
    return this.deps.projects.clearTranscription(projectId)
  }

  async revealModelsFolder(): Promise<string> {
    await mkdir(this.modelsFolder, { recursive: true })
    return this.modelsFolder
  }
}
