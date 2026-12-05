import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { AppError } from '@shared/errors'
import type { CaptionsOptions, CaptionsPlatforms, CaptionsRecord } from '@shared/captions/schema'
import { CaptionsPlatformsSchema, CaptionsRecordSchema } from '@shared/captions/schema'
import { applySafeFixes, captionsMarkdown, humanizerViolations } from '@shared/captions/humanizer'
import {
  captionsJsonSchema,
  fillCaptionsPrompt,
  optionsPromptVars,
  parseCaptionsObject,
  truncateTranscript
} from '@shared/captions/prompt'
import { ExportManifestSchema, type ExportRecord } from '@shared/schemas/studio'
import { slugifyName } from '@shared/export'
import { formatTimestamp } from '@shared/time'
import { writeJsonAtomic } from '../../stores/json-file'
import type { JobContext, JobManager } from '../../jobs/job-manager'
import type { ProjectStore } from '../../stores/project-store'
import type { SettingsStore } from '../../stores/settings-store'
import type { OpenRouterClient } from '../openrouter'
import type { StudioService } from '../studio'
import type { PromptStore } from '../prompt-store'
import type { SecretStore } from '../../stores/secret-store'

export interface CaptionsServiceDeps {
  settings: SettingsStore
  projects: ProjectStore
  studio: StudioService
  prompts: PromptStore
  openrouter: OpenRouterClient
  secrets: SecretStore
  jobs: JobManager
}

export interface CaptionsGenerateInput {
  projectId: string
  clipId: string
  platform?: keyof CaptionsPlatforms
}

export class CaptionsService {
  constructor(private readonly deps: CaptionsServiceDeps) {}

  async getState(projectId: string) {
    const studio = await this.deps.studio.getState(projectId)
    const defaults = this.defaultOptions()
    const clips = []
    for (const clip of studio.clips) {
      const record = await this.readRecord(projectId, clip.id)
      clips.push({
        clipId: clip.id,
        topic: clip.clip.topic,
        durationMs: Math.max(0, (clip.cut?.cutEndMs ?? 0) - (clip.cut?.cutStartMs ?? 0)),
        exported: Boolean(clip.exportRecord),
        exportFile: clip.exportRecord?.file ?? null,
        thumbnailPath: clip.thumbnailPath,
        record
      })
    }
    return { clips, defaults }
  }

  async generate(input: CaptionsGenerateInput): Promise<{ jobId: string; clipId: string }> {
    const state = await this.deps.studio.getState(input.projectId)
    const clip = state.clips.find((entry) => entry.id === input.clipId)
    if (!clip) throw new AppError('CLIP_NOT_FOUND', 'That clip was not found')
    const jobId = this.deps.jobs.start('captions.llm', (context) =>
      this.runGeneration(input, context)
    )
    return { jobId, clipId: input.clipId }
  }

  async generateBatch(projectId: string, clipIds: string[]): Promise<{ jobId: string }> {
    if (clipIds.length === 0) throw new AppError('NO_CLIPS', 'Select at least one clip')
    const jobId = this.deps.jobs.start('captions.llm', async (context) => {
      const queue = [...clipIds]
      let completed = 0
      const worker = async (): Promise<void> => {
        while (queue.length > 0) {
          const clipId = queue.shift()
          if (!clipId) return
          await this.runGeneration({ projectId, clipId }, context)
          completed += 1
          context.reportProgress(completed / clipIds.length)
        }
      }
      await Promise.all([worker(), worker()])
    })
    return { jobId }
  }

  async save(
    projectId: string,
    clipId: string,
    current: CaptionsPlatforms,
    reason = 'edit'
  ): Promise<CaptionsRecord> {
    const validated = CaptionsPlatformsSchema.parse(current)
    const existing = await this.readRecord(projectId, clipId)
    const now = new Date().toISOString()
    const record: CaptionsRecord = {
      clipId,
      current: validated,
      options: existing?.options ?? this.defaultOptions(),
      model: existing?.model ?? this.deps.settings.get().captionsModel ?? '',
      usage: existing?.usage ?? { promptTokens: null, completionTokens: null, costUsd: null },
      requests: existing?.requests ?? [],
      costUsd: existing?.costUsd ?? null,
      warnings: existing?.warnings ?? [],
      history: existing
        ? [...existing.history, { at: now, captions: existing.current, reason }]
        : [],
      updatedAt: now
    }
    const validatedRecord = CaptionsRecordSchema.parse(record)
    await this.writeRecord(projectId, validatedRecord)
    await this.writeMarkdown(projectId, clipId, validatedRecord)
    await this.deps.projects.setStepStatus(projectId, 'captions', 'done')
    return validatedRecord
  }

  async restore(projectId: string, clipId: string, index: number): Promise<CaptionsRecord> {
    const existing = await this.readRecord(projectId, clipId)
    const entry = existing?.history[index]
    if (!existing || !entry)
      throw new AppError('HISTORY_NOT_FOUND', 'That history item was not found')
    const record: CaptionsRecord = {
      ...existing,
      current: entry.captions,
      history: [
        ...existing.history,
        { at: new Date().toISOString(), captions: existing.current, reason: 'restore' }
      ],
      updatedAt: new Date().toISOString()
    }
    await this.writeRecord(projectId, record)
    await this.writeMarkdown(projectId, clipId, record)
    return record
  }

  private async runGeneration(input: CaptionsGenerateInput, context: JobContext): Promise<void> {
    const project = await this.deps.projects.get(input.projectId)
    const studio = await this.deps.studio.getState(input.projectId)
    const clip = studio.clips.find((entry) => entry.id === input.clipId)
    if (!clip) throw new AppError('CLIP_NOT_FOUND', 'That clip was not found')
    const settings = this.deps.settings.get()
    const existing = await this.readRecord(input.projectId, input.clipId)
    const options: CaptionsOptions = {
      ...this.defaultOptions(),
      ...(existing?.options ?? {}),
      ...(input.platform ? { platforms: [input.platform] } : {})
    }
    if (!existing) {
      options.platforms = input.platform ? [input.platform] : settings.captionPlatforms
      options.tone = settings.captionTone
      options.hashtagCount = settings.captionHashtagCount
      options.cta = settings.captionCta
      options.emojis = settings.captionEmojis
      options.language =
        settings.captionLanguage === 'auto'
          ? (project.transcription?.language ?? 'English')
          : settings.captionLanguage
      options.extraInstructions = settings.captionExtraInstructions
    }
    if (options.language === 'auto') {
      options.language = project.transcription?.language ?? 'English'
    }
    const key = await this.activeKey()
    const modelId = settings.captionsModel ?? settings.openrouterModel
    const models = await this.deps.openrouter.getModels()
    const model = models.models.find((entry) => entry.id === modelId) ?? models.models[0]
    if (!model) throw new AppError('MODEL_NOT_FOUND', 'No OpenRouter model is available')
    const template = await this.deps.prompts.readCaptionsPrompt()
    const variables = optionsPromptVars(options)
    const system = fillCaptionsPrompt(template, variables)
    const user = this.userMessage(project, clip, options)
    const messages = [
      { role: 'system' as const, content: system },
      { role: 'user' as const, content: user }
    ]
    context.log(`Generating captions for “${clip.clip.topic}” with ${model.name}…`)
    context.reportProgress(0.15)
    const structured = model.supportsJsonMode
    const responseFormat = structured
      ? {
          type: 'json_schema',
          json_schema: {
            name: 'captions',
            strict: true,
            schema: captionsJsonSchema(options.platforms)
          }
        }
      : undefined
    const requestLog: Array<{
      at: string
      model: string
      promptTokens: number | null
      completionTokens: number | null
      costUsd: number | null
    }> = []
    const first = await this.deps.openrouter.completeChat({
      key,
      model: model.id,
      messages,
      maxTokens: 4_000,
      temperature: 0.8,
      responseFormat,
      provider: structured ? { require_parameters: true } : undefined,
      signal: context.signal
    })
    requestLog.push({
      at: new Date().toISOString(),
      model: model.id,
      promptTokens: first.usage.promptTokens,
      completionTokens: first.usage.completionTokens,
      costUsd: first.usage.costUsd
    })
    context.reportProgress(0.6)
    let parsed = parseCaptionsObject(first.content)
    let violations = humanizerViolations(parsed, options)
    if (violations.length > 0) {
      context.log(`Rewriting ${violations.length} humanizer violation(s)…`)
      const second = await this.deps.openrouter.completeChat({
        key,
        model: model.id,
        messages: [
          ...messages,
          { role: 'assistant', content: first.content },
          {
            role: 'user',
            content: `Your captions violated these rules:\n${violations
              .map((violation) => `- ${violation}`)
              .join('\n')}\nReturn the corrected JSON only. Keep the same platforms.`
          }
        ],
        maxTokens: 4_000,
        temperature: 0.8,
        responseFormat,
        provider: structured ? { require_parameters: true } : undefined,
        signal: context.signal
      })
      requestLog.push({
        at: new Date().toISOString(),
        model: model.id,
        promptTokens: second.usage.promptTokens,
        completionTokens: second.usage.completionTokens,
        costUsd: second.usage.costUsd
      })
      parsed = parseCaptionsObject(second.content)
    }
    parsed = applySafeFixes(parsed, options)
    violations = humanizerViolations(parsed, options)
    const current = input.platform
      ? {
          ...(existing?.current ?? {}),
          ...(parsed[input.platform] ? { [input.platform]: parsed[input.platform] } : {})
        }
      : parsed
    const now = new Date().toISOString()
    const record: CaptionsRecord = {
      clipId: input.clipId,
      current,
      options,
      model: model.id,
      usage: {
        promptTokens: requestLog.reduce((sum, entry) => sum + (entry.promptTokens ?? 0), 0),
        completionTokens: requestLog.reduce((sum, entry) => sum + (entry.completionTokens ?? 0), 0),
        costUsd: requestLog.reduce((sum, entry) => sum + (entry.costUsd ?? 0), 0)
      },
      requests: [...(existing?.requests ?? []), ...requestLog],
      costUsd:
        (existing?.costUsd ?? 0) + requestLog.reduce((sum, entry) => sum + (entry.costUsd ?? 0), 0),
      warnings: violations,
      history: existing
        ? [...existing.history, { at: now, captions: existing.current, reason: 'generate' }]
        : [],
      updatedAt: now
    }
    const validated = CaptionsRecordSchema.parse(record)
    await this.writeRecord(input.projectId, validated)
    await this.writeMarkdown(input.projectId, input.clipId, validated)
    await this.deps.projects.setStepStatus(input.projectId, 'captions', 'done')
    context.reportProgress(1)
    context.log(
      `Captions ready for “${clip.clip.topic}”${violations.length ? ` with ${violations.length} warning(s)` : ''}.`
    )
  }

  private userMessage(
    project: Awaited<ReturnType<ProjectStore['get']>>,
    clip: Awaited<ReturnType<StudioService['getState']>>['clips'][number],
    options: CaptionsOptions
  ): string {
    const source = project.source
    const transcript = truncateTranscript(clip.clip.transcriptionPart)
    return [
      `Video title: ${source?.title ?? 'Untitled'}`,
      source?.url ? `Source: ${source.url}` : '',
      `Clip topic: ${clip.clip.topic}`,
      `Viewer value: ${clip.clip.viewerValue}`,
      `Content type: ${clip.clip.contentType}`,
      `Scores: virality ${clip.clip.viralityScore}, value ${clip.clip.valueScore}`,
      `Duration: ${formatTimestamp(
        Math.max(1, (clip.cut?.cutEndMs ?? 0) - (clip.cut?.cutStartMs ?? 0))
      )}`,
      `Language: ${options.language}`,
      `Platforms: ${options.platforms.join(', ')}`,
      '',
      'Exact transcript:',
      transcript
    ]
      .filter(Boolean)
      .join('\n')
  }

  private defaultOptions(): CaptionsOptions {
    const settings = this.deps.settings.get()
    return {
      platforms: settings.captionPlatforms,
      tone: settings.captionTone,
      hashtagCount: settings.captionHashtagCount,
      cta: settings.captionCta,
      emojis: settings.captionEmojis,
      language: settings.captionLanguage === 'auto' ? 'auto' : settings.captionLanguage,
      extraInstructions: settings.captionExtraInstructions
    }
  }

  private async activeKey(): Promise<string> {
    const key = await this.deps.secrets.getActive()
    if (!key) throw new AppError('NO_API_KEY', 'Add an OpenRouter API key first')
    return key.value
  }

  private async readRecord(projectId: string, clipId: string): Promise<CaptionsRecord | null> {
    try {
      return CaptionsRecordSchema.parse(
        JSON.parse(
          await readFile(join(this.projectDir(projectId), 'captions', `${clipId}.json`), 'utf8')
        )
      )
    } catch {
      return null
    }
  }

  private async writeRecord(projectId: string, record: CaptionsRecord): Promise<void> {
    await writeJsonAtomic(
      join(this.projectDir(projectId), 'captions', `${record.clipId}.json`),
      record
    )
  }

  private async writeMarkdown(
    projectId: string,
    clipId: string,
    record: CaptionsRecord
  ): Promise<void> {
    const project = await this.deps.projects.get(projectId)
    const studio = await this.deps.studio.getState(projectId)
    const clip = studio.clips.find((entry) => entry.id === clipId)
    let file = join(this.projectDir(projectId), 'captions', `${clipId}.captions.md`)
    let exportRecord: ExportRecord | null = null
    if (clip?.exportRecord) {
      exportRecord = clip.exportRecord
      file = exportRecord.file.replace(/\.mp4$/i, '.captions.md')
    }
    await mkdir(join(this.projectDir(projectId), 'captions'), { recursive: true })
    await writeFile(file, captionsMarkdown(record.current), 'utf8')
    if (exportRecord) {
      const manifestFile = join(
        this.deps.settings.get().outputDir,
        slugifyName(project.name, 60),
        'exports.json'
      )
      try {
        const manifest = ExportManifestSchema.parse(
          JSON.parse(await readFile(manifestFile, 'utf8'))
        )
        const next = manifest.exports.map((entry) =>
          entry.clipId === clipId ? { ...entry, captionsPath: file } : entry
        )
        await writeJsonAtomic(manifestFile, { exports: next })
      } catch {
        // Manifest absent or invalid; captions still saved.
      }
    }
  }

  private projectDir(projectId: string): string {
    return join(this.deps.settings.get().workspaceDir, projectId)
  }
}
