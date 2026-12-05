import { EventEmitter } from 'node:events'
import { mkdir, readFile, readdir, rm } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { nanoid } from 'nanoid'
import { z } from 'zod'
import { AppError } from '@shared/errors'
import { formatTimestamp } from '@shared/time'
import { WordSchema, type Word } from '@shared/schemas/transcription'
import {
  ClipsRunSchema,
  ClipsRunSummarySchema,
  type ClipsEstimate,
  type ClipsMetaFile,
  type ClipsMetaItem,
  type ClipsRun,
  type ClipsRunSummary,
  type ClipsState,
  type ClipContract,
  type OpenRouterModelInfo,
  type PromptBucket,
  type PromptFile
} from '@shared/clips/schema'
import { formatDurationHms } from '@shared/prompts/frontmatter'
import { contextWarning, estimateCostUsd, estimateTokens } from '@shared/clips/tokens'
import {
  parseAndValidateClips,
  validateClipItems,
  type ClipValidationContext
} from '@shared/clips/validate'
import { ClipParseError } from '@shared/clips/parse'
import { budgetMessage, overBudget } from '@shared/openrouter/budget'
import type { Project } from '@shared/schemas/project'
import type { ProjectStore } from '../../stores/project-store'
import type { SettingsStore } from '../../stores/settings-store'
import type { SecretStore } from '../../stores/secret-store'
import type { JobContext, JobManager } from '../../jobs/job-manager'
import type { OpenRouterClient, OpenRouterMessage, StreamUsage } from '../openrouter'
import type { WhisperService } from '../whisper'
import type { PromptStore } from '../prompt-store'
import { writeJsonAtomic } from '../../stores/json-file'
export interface ClipsServiceDeps {
  userDataDir: string
  settings: SettingsStore
  projects: ProjectStore
  secrets: SecretStore
  jobs: JobManager
  whisper: WhisperService
  prompts: PromptStore
  openrouter: OpenRouterClient
}

export interface StartClipsInput {
  projectId: string
  model: string
  promptId: string
  bucket: PromptBucket
  maxClips: number
  allowOverBudget?: boolean
}

interface PreparedRequest {
  runId: string
  projectId: string
  project: Project
  sourceDurationMs: number
  words: Word[]
  model: OpenRouterModelInfo
  prompt: PromptFile
  messages: OpenRouterMessage[]
  requestChars: number
  estimatedInputTokens: number
  estimatedCostUsd: number | null
  estimatedOutputTokens: number
  maxTokens: number
  reasoningEffort: 'none' | 'minimal' | 'low' | 'medium' | 'high' | null
  allowOverBudget: boolean
  bucket: PromptBucket
  maxClips: number
  continuation?: { previous: ClipsRun }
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

export class ClipsService extends EventEmitter {
  constructor(private readonly deps: ClipsServiceDeps) {
    super()
  }

  async getState(projectId: string): Promise<ClipsState> {
    const project = await this.deps.projects.get(projectId)
    const clipsDir = join(this.projectDir(projectId), 'clips')
    const { clips, meta } = await this.readCurrentClips(project, clipsDir)

    let run: ClipsRun | null = null
    if (project.clipsRunId) {
      run = await this.readRun(projectId, project.clipsRunId)
    }
    return {
      clips,
      meta,
      runId: project.clipsRunId,
      run,
      runs: await this.listRuns(projectId)
    }
  }

  private async readCurrentClips(
    project: Project,
    clipsDir: string
  ): Promise<{ clips: ClipContract[]; meta: ClipsMetaFile }> {
    try {
      const parsedClips = z
        .array(z.object({}).passthrough())
        .parse(JSON.parse(await readFile(join(clipsDir, 'clips.json'), 'utf8')))
      const parsedMeta = JSON.parse(await readFile(join(clipsDir, 'clips.meta.json'), 'utf8')) as {
        runId?: string | null
        items?: ClipsMetaItem[]
      }
      return {
        clips: parsedClips as ClipContract[],
        meta: {
          runId: parsedMeta.runId ?? project.clipsRunId ?? null,
          items: parsedMeta.items ?? []
        }
      }
    } catch {
      return { clips: [], meta: { runId: null, items: [] } }
    }
  }

  async listRuns(projectId: string): Promise<ClipsRunSummary[]> {
    const dir = join(this.projectDir(projectId), 'llm', 'runs')
    const names = await readdir(dir).catch(() => [] as string[])
    const runs: ClipsRunSummary[] = []
    for (const name of names.filter((entry) => entry.endsWith('.json'))) {
      try {
        const run = ClipsRunSchema.parse(JSON.parse(await readFile(join(dir, name), 'utf8')))
        runs.push(ClipsRunSummarySchema.parse(run))
      } catch {
        // Ignore unreadable runs.
      }
    }
    return runs.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
  }

  async estimate(input: StartClipsInput): Promise<ClipsEstimate> {
    const prepared = await this.prepare(input, false)
    return {
      requestChars: prepared.requestChars,
      inputTokens: prepared.estimatedInputTokens,
      outputTokens: prepared.estimatedOutputTokens,
      estimatedCostUsd: prepared.estimatedCostUsd,
      contextLength: prepared.model.contextLength,
      warning: contextWarning(prepared.estimatedInputTokens, prepared.model.contextLength)
    }
  }

  async start(input: StartClipsInput): Promise<{ jobId: string; runId: string }> {
    const prepared = await this.prepare(input, true)
    const limit = this.deps.settings.get().maxCostPerRequestUsd ?? 0.05
    if (!input.allowOverBudget && overBudget(prepared.estimatedCostUsd, limit)) {
      throw new AppError('BUDGET_EXCEEDED', budgetMessage(prepared.estimatedCostUsd!, limit))
    }
    prepared.allowOverBudget = input.allowOverBudget === true
    await this.deps.settings.update({ openrouterModel: input.model })
    const jobId = this.deps.jobs.start('clips.llm', (context) =>
      this.runPrepared(prepared, input.model, context)
    )
    return { jobId, runId: prepared.runId }
  }

  async continueRun(projectId: string, runId: string): Promise<{ jobId: string; runId: string }> {
    const previous = await this.readRun(projectId, runId)
    if (!previous) throw new AppError('RUN_NOT_FOUND', 'That run was not found')
    const project = await this.deps.projects.get(projectId)
    const transcript = await this.transcriptContext(projectId)
    const model = await this.findModel(previous.model)
    const continuationMessage =
      'Continue the JSON array from where you stopped. Output only the remaining items as a JSON array, following the exact same nine-key contract. Do not repeat items already returned.'
    const messages: OpenRouterMessage[] = [
      ...previous.messages,
      { role: 'assistant', content: previous.rawResponse },
      { role: 'user', content: continuationMessage }
    ]
    const prepared = this.finishPreparation({
      runId: nanoid(10),
      projectId,
      project,
      sourceDurationMs: transcript.sourceDurationMs,
      words: transcript.words,
      model,
      prompt: {
        id: previous.promptId,
        name: previous.promptName,
        bucket: previous.bucket,
        version: previous.promptVersion,
        builtin: true,
        path: null,
        content: ''
      },
      messages,
      requestChars: messages.reduce((sum, message) => sum + message.content.length, 0),
      bucket: previous.bucket,
      maxClips: previous.maxClips,
      continuation: { previous }
    })
    await this.deps.secrets.getActive().then((active) => {
      if (!active) throw new AppError('NO_API_KEY', 'Add an OpenRouter API key first')
    })
    const jobId = this.deps.jobs.start('clips.llm', (context) =>
      this.runPrepared(prepared, model.id, context)
    )
    return { jobId, runId: prepared.runId }
  }

  async fixupRun(projectId: string, runId: string): Promise<{ jobId: string; runId: string }> {
    const previous = await this.readRun(projectId, runId)
    if (!previous) throw new AppError('RUN_NOT_FOUND', 'That run was not found')
    const project = await this.deps.projects.get(projectId)
    const transcript = await this.transcriptContext(projectId)
    const model = await this.findModel(previous.model)
    const issue =
      previous.parseError ??
      previous.warnings.join('; ') ??
      'The response did not match the nine-key clips JSON contract.'
    const messages: OpenRouterMessage[] = [
      ...previous.messages,
      { role: 'assistant', content: previous.rawResponse },
      {
        role: 'user',
        content: `Your response could not be accepted: ${issue}\nReturn the corrected result now. Output only a valid JSON array with exactly the nine contract keys and no other text.`
      }
    ]
    const prepared = this.finishPreparation({
      runId: nanoid(10),
      projectId,
      project,
      sourceDurationMs: transcript.sourceDurationMs,
      words: transcript.words,
      model,
      prompt: {
        id: previous.promptId,
        name: previous.promptName,
        bucket: previous.bucket,
        version: previous.promptVersion,
        builtin: true,
        path: null,
        content: ''
      },
      messages,
      requestChars: messages.reduce((sum, message) => sum + message.content.length, 0),
      bucket: previous.bucket,
      maxClips: previous.maxClips
    })
    await this.deps.secrets.getActive().then((active) => {
      if (!active) throw new AppError('NO_API_KEY', 'Add an OpenRouter API key first')
    })
    const jobId = this.deps.jobs.start('clips.llm', (context) =>
      this.runPrepared(prepared, model.id, context)
    )
    return { jobId, runId: prepared.runId }
  }

  async selectRun(projectId: string, runId: string): Promise<ClipsState> {
    const run = await this.readRun(projectId, runId)
    if (!run || run.clips.length === 0) {
      throw new AppError('RUN_HAS_NO_CLIPS', 'That run has no valid clips to load')
    }
    await this.writeClips(projectId, run.clips, run.metaItems, runId)
    await this.deps.projects.setClipsRunId(projectId, runId)
    await this.deps.projects.setStepStatus(projectId, 'clips', 'done')
    return this.getState(projectId)
  }

  async updateClip(
    projectId: string,
    index: number,
    patch: {
      startTime: string
      endTime: string
      topic: string
      contentType: string
      viewerValue: string
      viralityScore: number
      valueScore: number
    }
  ): Promise<ClipsState> {
    const state = await this.getState(projectId)
    const existing = state.clips[index]
    if (!existing) throw new AppError('CLIP_NOT_FOUND', 'That clip index is out of range')
    const project = await this.deps.projects.get(projectId)
    const transcript = await this.transcriptContext(projectId)
    const bucket = state.run?.bucket ?? 'short'
    const candidates = state.clips.map((clip, clipIndex) =>
      clipIndex === index
        ? {
            ...clip,
            startTime: patch.startTime,
            endTime: patch.endTime,
            totalDuration: existing.totalDuration,
            topic: patch.topic,
            contentType: patch.contentType,
            viewerValue: patch.viewerValue,
            viralityScore: patch.viralityScore,
            valueScore: patch.valueScore
          }
        : clip
    )
    const validated = validateClipItems(candidates, {
      sourceDurationMs: project.source?.durationMs ?? transcript.sourceDurationMs,
      bucket,
      words: transcript.words
    })
    const metaItems = validated.metaItems.map((item, itemIndex) => ({
      ...item,
      id: state.meta.items[itemIndex]?.id ?? item.id,
      selected: state.meta.items[itemIndex]?.selected ?? true,
      original: state.meta.items[itemIndex]?.original ?? item.original
    }))
    await this.writeClips(projectId, validated.clips, metaItems, state.runId)
    await this.updateRunFromCurrent(projectId, validated.clips, metaItems)
    return this.getState(projectId)
  }

  async setSelection(projectId: string, indices: number[]): Promise<ClipsState> {
    const state = await this.getState(projectId)
    const selected = new Set(indices)
    const metaItems = state.meta.items.map((item, index) => ({
      ...item,
      selected: selected.has(index)
    }))
    await this.writeClips(projectId, state.clips, metaItems, state.runId)
    await this.updateRunFromCurrent(projectId, state.clips, metaItems)
    return this.getState(projectId)
  }

  async uploadJson(projectId: string, filePath: string, bucket: PromptBucket): Promise<ClipsState> {
    const project = await this.deps.projects.get(projectId)
    const transcript = await this.transcriptContext(projectId)
    const raw = await readFile(filePath, 'utf8')
    const runId = nanoid(10)
    const started = Date.now()
    try {
      const validated = parseAndValidateClips(raw, null, {
        sourceDurationMs: project.source?.durationMs ?? transcript.sourceDurationMs,
        bucket,
        words: transcript.words
      })
      const run = this.buildRun({
        id: runId,
        projectId,
        model: 'uploaded',
        modelName: 'Uploaded JSON',
        promptId: 'uploaded',
        promptName: 'Uploaded JSON',
        promptVersion: 1,
        bucket,
        maxClips: validated.clips.length,
        maxTokens: 16_000,
        reasoningEffort: null,
        provider: null,
        requestChars: raw.length,
        estimatedInputTokens: 0,
        estimatedCostUsd: null,
        actualPromptTokens: null,
        completionTokens: null,
        costUsd: null,
        durationMs: Date.now() - started,
        finishReason: null,
        rawResponse: raw,
        reasoning: '',
        messages: [],
        clips: validated.clips,
        metaItems: validated.metaItems,
        parseError: null,
        warnings: [...validated.warnings, ...validated.parseErrors],
        origin: 'uploaded'
      })
      await this.saveRun(run)
      await this.writeClips(projectId, run.clips, run.metaItems, runId)
      await this.deps.projects.setClipsRunId(projectId, runId)
      await this.deps.projects.setStepStatus(projectId, 'clips', 'done')
      return this.getState(projectId)
    } catch (error) {
      throw new AppError(
        'CLIPS_UPLOAD_INVALID',
        error instanceof Error ? error.message : String(error)
      )
    }
  }

  async removeClips(projectId: string): Promise<ClipsState> {
    const clipsDir = join(this.projectDir(projectId), 'clips')
    await Promise.all([
      rm(join(clipsDir, 'clips.json'), { force: true }).catch(() => undefined),
      rm(join(clipsDir, 'clips.meta.json'), { force: true }).catch(() => undefined)
    ])
    await this.deps.projects.clearClips(projectId)
    return this.getState(projectId)
  }

  async buildExport(projectId: string): Promise<{ content: string; fileName: string }> {
    const project = await this.deps.projects.get(projectId)
    const content = await readFile(join(this.projectDir(projectId), 'clips', 'clips.json'), 'utf8')
    return { content, fileName: `${slugify(project.name)}-clips.json` }
  }

  private async prepare(input: StartClipsInput, requireKey: boolean): Promise<PreparedRequest> {
    const project = await this.deps.projects.get(input.projectId)
    const transcript = await this.transcriptContext(input.projectId)
    const prompt = await this.deps.prompts.get(input.promptId)
    const contract = await this.deps.prompts.readContract()
    const model = await this.findModel(input.model)
    const source = project.source
    if (!source) throw new AppError('NO_SOURCE', 'Add a source video first')
    const variables = {
      videoTitle: source.title ?? basename(source.path),
      videoDuration: formatDurationHms(source.durationMs),
      language: project.transcription?.language ?? project.transcriptionLanguage,
      maxClips: input.maxClips
    }
    const system = `${prompt.content.trim()}\n\n${contract.trim()}`
      .replaceAll('{{videoTitle}}', variables.videoTitle)
      .replaceAll('{{videoDuration}}', variables.videoDuration)
      .replaceAll('{{language}}', variables.language)
      .replaceAll('{{maxClips}}', String(variables.maxClips))
    const lines = transcript.segments
      .map(
        (segment) =>
          `[${formatTimestamp(segment.startMs)} --> ${formatTimestamp(segment.endMs)}] ${segment.text}`
      )
      .join('\n')
    const user = `Transcript (timestamps are HH:MM:SS,mmm):\n${lines}`
    const messages: OpenRouterMessage[] = [
      { role: 'system', content: system },
      { role: 'user', content: user }
    ]
    if (requireKey) {
      const active = await this.deps.secrets.getActive()
      if (!active) throw new AppError('NO_API_KEY', 'Add an OpenRouter API key first')
    }
    return this.finishPreparation({
      runId: nanoid(10),
      projectId: input.projectId,
      project,
      sourceDurationMs: source.durationMs,
      words: transcript.words,
      model,
      prompt,
      messages,
      requestChars: messages.reduce((sum, message) => sum + message.content.length, 0),
      bucket: input.bucket,
      maxClips: input.maxClips
    })
  }

  private finishPreparation(input: {
    runId: string
    projectId: string
    project: Project
    sourceDurationMs: number
    words: Word[]
    model: OpenRouterModelInfo
    prompt: PromptFile
    messages: OpenRouterMessage[]
    requestChars: number
    bucket: PromptBucket
    maxClips: number
    allowOverBudget?: boolean
    continuation?: { previous: ClipsRun }
  }): PreparedRequest {
    const maxTokens = this.deps.settings.get().clipsMaxTokens ?? 16_000
    const estimatedInputTokens = estimateTokens(input.requestChars)
    const estimatedOutputTokens = maxTokens
    const estimatedCostUsd = estimateCostUsd({
      inputTokens: estimatedInputTokens,
      outputTokens: estimatedOutputTokens,
      promptPricePerMillion: input.model.promptPricePerMillion,
      completionPricePerMillion: input.model.completionPricePerMillion
    })
    return {
      ...input,
      estimatedInputTokens,
      estimatedOutputTokens,
      estimatedCostUsd,
      maxTokens,
      reasoningEffort: input.model.supportedParameters.includes('reasoning')
        ? input.model.reasoning?.mandatory
          ? 'low'
          : 'none'
        : null,
      allowOverBudget: input.allowOverBudget ?? false
    }
  }

  private async runPrepared(
    prepared: PreparedRequest,
    modelId: string,
    context: JobContext
  ): Promise<void> {
    const key = await this.deps.secrets.getActive()
    if (!key) throw new AppError('NO_API_KEY', 'Add an OpenRouter API key first')
    const limit = this.deps.settings.get().maxCostPerRequestUsd ?? 0.05
    if (!prepared.allowOverBudget && overBudget(prepared.estimatedCostUsd, limit)) {
      throw new AppError('BUDGET_EXCEEDED', budgetMessage(prepared.estimatedCostUsd!, limit))
    }
    context.log(
      `Sending ${prepared.requestChars.toLocaleString()} chars (~${prepared.estimatedInputTokens.toLocaleString()} tokens) to ${prepared.model.name}…`
    )
    context.reportProgress(0.05)
    const started = performance.now()
    let usage: StreamUsage = { promptTokens: null, completionTokens: null, costUsd: null }
    let finishReason: string | null = null
    let rawContent = ''
    let reasoningContent = ''

    try {
      const result = await this.deps.openrouter.streamChat({
        key: key.value,
        model: modelId,
        messages: prepared.messages,
        maxTokens: prepared.maxTokens,
        reasoning: prepared.reasoningEffort ? { effort: prepared.reasoningEffort } : undefined,
        signal: context.signal,
        onEvent: (event) => {
          if (event.kind === 'delta') {
            this.emit('event', {
              kind: 'delta',
              runId: prepared.runId,
              text: event.text,
              reasoning: event.reasoning
            })
          } else if (event.kind === 'usage') {
            usage = event.usage
            this.emit('event', {
              kind: 'usage',
              runId: prepared.runId,
              promptTokens: event.usage.promptTokens,
              completionTokens: event.usage.completionTokens,
              costUsd: event.usage.costUsd
            })
          } else {
            finishReason = event.reason
            this.emit('event', {
              kind: 'finish',
              runId: prepared.runId,
              finishReason: event.reason
            })
          }
        }
      })
      context.reportProgress(0.9)
      finishReason = result.finishReason
      rawContent = result.content
      reasoningContent = result.reasoning
      const durationMs = Math.round(performance.now() - started)
      const validationContext: ClipValidationContext = {
        sourceDurationMs: prepared.sourceDurationMs,
        bucket: prepared.bucket,
        words: prepared.words
      }
      const validated = parseAndValidateClips(
        result.content,
        result.finishReason,
        validationContext
      )
      let clips = validated.clips
      let metaItems = validated.metaItems
      const warnings = [...validated.warnings, ...validated.parseErrors]
      if (prepared.continuation) {
        const previous = prepared.continuation.previous
        clips = [...previous.clips, ...clips]
        metaItems = [
          ...previous.metaItems,
          ...metaItems.map((item, index) => ({
            ...item,
            id: `clip-${previous.clips.length + index + 1}`,
            index: previous.clips.length + index
          }))
        ]
        warnings.push(`Continued from run ${previous.id}; merged clips.`)
      }
      const run = this.buildRun({
        id: prepared.runId,
        projectId: prepared.projectId,
        model: modelId,
        modelName: prepared.model.name,
        promptId: prepared.prompt.id,
        promptName: prepared.prompt.name,
        promptVersion: prepared.prompt.version,
        bucket: prepared.bucket,
        maxClips: prepared.maxClips,
        maxTokens: prepared.maxTokens,
        reasoningEffort: prepared.reasoningEffort,
        provider: null,
        requestChars: prepared.requestChars,
        estimatedInputTokens: prepared.estimatedInputTokens,
        estimatedCostUsd: prepared.estimatedCostUsd,
        actualPromptTokens: result.usage.promptTokens ?? usage.promptTokens,
        completionTokens: result.usage.completionTokens ?? usage.completionTokens,
        costUsd: result.usage.costUsd ?? usage.costUsd,
        durationMs,
        finishReason: result.finishReason,
        rawResponse: result.content,
        reasoning: result.reasoning,
        messages: prepared.messages,
        clips,
        metaItems,
        parseError: null,
        warnings,
        origin: 'openrouter'
      })
      await this.saveRun(run)
      await this.writeClips(prepared.projectId, clips, metaItems, prepared.runId)
      await this.deps.projects.setClipsRunId(prepared.projectId, prepared.runId)
      await this.deps.projects.setStepStatus(prepared.projectId, 'clips', 'done')
      context.reportProgress(1)
      context.log(
        `Clips ready — ${clips.length} valid clip${clips.length === 1 ? '' : 's'} in ${durationMs} ms at ${
          typeof run.costUsd === 'number' ? `$${run.costUsd.toFixed(4)}` : 'unknown cost'
        }.`
      )
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      const run = this.buildRun({
        id: prepared.runId,
        projectId: prepared.projectId,
        model: modelId,
        modelName: prepared.model.name,
        promptId: prepared.prompt.id,
        promptName: prepared.prompt.name,
        promptVersion: prepared.prompt.version,
        bucket: prepared.bucket,
        maxClips: prepared.maxClips,
        maxTokens: prepared.maxTokens,
        reasoningEffort: prepared.reasoningEffort,
        provider: null,
        requestChars: prepared.requestChars,
        estimatedInputTokens: prepared.estimatedInputTokens,
        estimatedCostUsd: prepared.estimatedCostUsd,
        actualPromptTokens: usage.promptTokens,
        completionTokens: usage.completionTokens,
        costUsd: usage.costUsd,
        durationMs: Math.round(performance.now() - started),
        finishReason,
        rawResponse: rawContent,
        reasoning: reasoningContent,
        messages: prepared.messages,
        clips: [],
        metaItems: [],
        parseError: message,
        warnings: error instanceof ClipParseError ? [error.message] : [],
        origin: 'openrouter'
      })
      await this.saveRun(run).catch(() => undefined)
      throw error
    }
  }

  private buildRun(input: Omit<ClipsRun, 'createdAt' | 'clipCount'>): ClipsRun {
    return ClipsRunSchema.parse({
      ...input,
      clipCount: input.clips.length,
      createdAt: new Date().toISOString()
    })
  }

  private async saveRun(run: ClipsRun): Promise<void> {
    const dir = join(this.projectDir(run.projectId), 'llm', 'runs')
    await mkdir(dir, { recursive: true })
    await writeJsonAtomic(join(dir, `${run.id}.json`), run)
  }

  private async writeClips(
    projectId: string,
    clips: ClipContract[],
    metaItems: ClipsMetaItem[],
    runId: string | null
  ): Promise<void> {
    const dir = join(this.projectDir(projectId), 'clips')
    await mkdir(dir, { recursive: true })
    const meta: ClipsMetaFile = { runId, items: metaItems }
    await writeJsonAtomic(join(dir, 'clips.json'), clips)
    await writeJsonAtomic(join(dir, 'clips.meta.json'), meta)
  }

  private async updateRunFromCurrent(
    projectId: string,
    clips: ClipContract[],
    metaItems: ClipsMetaItem[]
  ): Promise<void> {
    const project = await this.deps.projects.get(projectId)
    if (!project.clipsRunId) return
    const run = await this.readRun(projectId, project.clipsRunId)
    if (!run) return
    await this.saveRun({ ...run, clips, metaItems })
  }

  private async readRun(projectId: string, runId: string): Promise<ClipsRun | null> {
    const file = join(this.projectDir(projectId), 'llm', 'runs', `${runId}.json`)
    try {
      return ClipsRunSchema.parse(JSON.parse(await readFile(file, 'utf8')))
    } catch {
      return null
    }
  }

  private async findModel(modelId: string): Promise<OpenRouterModelInfo> {
    const models = await this.deps.openrouter.getModels()
    const model = models.models.find((candidate) => candidate.id === modelId)
    if (!model) throw new AppError('MODEL_NOT_FOUND', 'That model is not in the OpenRouter list')
    return model
  }

  private async transcriptContext(projectId: string): Promise<{
    sourceDurationMs: number
    words: Word[]
    segments: Array<{ startMs: number; endMs: number; text: string }>
  }> {
    const project = await this.deps.projects.get(projectId)
    const output = await this.deps.whisper.getOutput(projectId)
    if (!output.segments.length) {
      throw new AppError('NO_TRANSCRIPT', 'Finish transcription before generating clips')
    }
    let words: Word[] = []
    if (project.transcription?.wordsPath) {
      try {
        words = z
          .array(WordSchema)
          .parse(JSON.parse(await readFile(project.transcription.wordsPath, 'utf8')))
      } catch {
        words = []
      }
    }
    return {
      sourceDurationMs: project.source?.durationMs ?? 0,
      words,
      segments: output.segments
    }
  }

  private projectDir(projectId: string): string {
    return join(this.deps.settings.get().workspaceDir, projectId)
  }
}
