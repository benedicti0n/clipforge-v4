import { z } from 'zod'
import { AppError } from '@shared/errors'
import {
  OpenRouterModelsSchema,
  type KeyTestResult,
  type OpenRouterModelInfo,
  type OpenRouterModels
} from '@shared/clips/schema'
import { SseParser } from '@shared/openrouter/sse'
import { readJsonFile, writeJsonAtomic } from '../../stores/json-file'

const CACHE_TTL_MS = 24 * 60 * 60 * 1000

const RawModelSchema = z
  .object({
    id: z.string(),
    name: z.string().optional(),
    context_length: z.number().optional(),
    pricing: z
      .object({
        prompt: z.union([z.string(), z.number()]).optional(),
        completion: z.union([z.string(), z.number()]).optional()
      })
      .passthrough()
      .optional(),
    top_provider: z
      .object({
        max_completion_tokens: z.number().nullable().optional()
      })
      .passthrough()
      .optional(),
    supported_parameters: z.array(z.string()).optional(),
    reasoning: z
      .object({
        mandatory: z.boolean().optional(),
        default_enabled: z.boolean().nullable().optional(),
        default_effort: z.string().nullable().optional(),
        supported_efforts: z.array(z.string()).nullable().optional()
      })
      .passthrough()
      .nullable()
      .optional()
  })
  .passthrough()

const RawModelsResponseSchema = z.object({ data: z.array(RawModelSchema) }).passthrough()

const RawKeyResponseSchema = z
  .object({
    data: z
      .object({
        label: z.string().optional(),
        usage: z.number().optional(),
        limit: z.number().nullable().optional(),
        limit_remaining: z.number().nullable().optional(),
        is_free_tier: z.boolean().optional()
      })
      .passthrough()
      .optional()
  })
  .passthrough()

export interface OpenRouterMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
}

export interface StreamUsage {
  promptTokens: number | null
  completionTokens: number | null
  costUsd: number | null
}

export type StreamEvent =
  | { kind: 'delta'; text: string; reasoning: boolean }
  | { kind: 'usage'; usage: StreamUsage }
  | { kind: 'finish'; reason: string | null }

export interface StreamChatInput {
  key: string
  model: string
  messages: OpenRouterMessage[]
  maxTokens: number
  temperature?: number
  reasoning?: { effort: 'none' | 'minimal' | 'low' | 'medium' | 'high' }
  signal: AbortSignal
  onEvent: (event: StreamEvent) => void
}

export interface StreamChatResult {
  content: string
  reasoning: string
  usage: StreamUsage
  finishReason: string | null
}

export interface OpenRouterClientOptions {
  cacheFile: string
  baseUrl?: string
}

function pricePerMillion(value: string | number | undefined): number | null {
  if (value === undefined) return null
  const number = Number(value)
  return Number.isFinite(number) ? Number((number * 1_000_000).toFixed(6)) : null
}

/** Old caches predate supportedParameters/reasoning metadata and would hide capabilities. */
function isCurrentModelCache(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false
  const cache = value as { schemaVersion?: unknown; models?: unknown }
  if (cache.schemaVersion !== 3 || !Array.isArray(cache.models)) return false
  return cache.models.every((model) => {
    if (!model || typeof model !== 'object') return false
    const entry = model as { supportedParameters?: unknown; reasoning?: unknown }
    return Array.isArray(entry.supportedParameters) && 'reasoning' in entry
  })
}

function retryAfterSeconds(response: Response): number {
  const header = response.headers.get('retry-after')
  if (!header) return 2
  const seconds = Number(header)
  return Number.isFinite(seconds) ? Math.min(30, Math.max(1, seconds)) : 2
}

function abortableDelay(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new Error('Job cancelled'))
      return
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    const onAbort = (): void => {
      clearTimeout(timer)
      reject(new Error('Job cancelled'))
    }
    signal.addEventListener('abort', onAbort, { once: true })
  })
}

function mapHttpError(status: number, body: string): AppError {
  if (status === 401) {
    return new AppError('OPENROUTER_UNAUTHORIZED', 'OpenRouter rejected the API key (401).')
  }
  if (status === 402) {
    return new AppError('OPENROUTER_CREDITS', 'OpenRouter credits are exhausted (402).')
  }
  if (status === 403) {
    return new AppError('OPENROUTER_FORBIDDEN', 'OpenRouter blocked this request (403).')
  }
  if (status === 408 || status === 429) {
    return new AppError('OPENROUTER_RATE_LIMITED', 'OpenRouter is rate limiting (429). Try again.')
  }
  if (status >= 500) {
    return new AppError(
      'OPENROUTER_PROVIDER',
      `OpenRouter/provider error (${status}). ${body.slice(0, 200)}`
    )
  }
  return new AppError('OPENROUTER_ERROR', `OpenRouter error ${status}: ${body.slice(0, 200)}`)
}

export class OpenRouterClient {
  private readonly baseUrl: string

  constructor(private readonly options: OpenRouterClientOptions) {
    this.baseUrl = (
      options.baseUrl ??
      process.env.CLIPFORGE_OPENROUTER_BASE_URL ??
      'https://openrouter.ai/api/v1'
    ).replace(/\/+$/, '')
  }

  async getModels(force = false): Promise<OpenRouterModels> {
    if (!force) {
      try {
        const cached = await readJsonFile<unknown>(this.options.cacheFile)
        if (cached && isCurrentModelCache(cached)) {
          const parsed = OpenRouterModelsSchema.parse(cached)
          if (Date.now() - Date.parse(parsed.fetchedAt) < CACHE_TTL_MS) {
            return { ...parsed, fromCache: true }
          }
        }
      } catch {
        // Fall through to the live request.
      }
    }

    let response: Response
    try {
      response = await fetch(`${this.baseUrl}/models`, {
        signal: AbortSignal.timeout(20_000)
      })
    } catch (error) {
      const cached = await this.readAnyCache()
      if (cached) return cached
      throw new AppError(
        'OPENROUTER_NETWORK',
        `Could not reach OpenRouter: ${error instanceof Error ? error.message : String(error)}`,
        { cause: error }
      )
    }
    if (!response.ok) {
      const body = await response.text().catch(() => '')
      throw mapHttpError(response.status, body)
    }
    const raw = RawModelsResponseSchema.safeParse(await response.json())
    if (!raw.success) {
      throw new AppError('OPENROUTER_MODELS_INVALID', 'OpenRouter returned unexpected model data')
    }
    const models: OpenRouterModelInfo[] = raw.data.data.map((model) => {
      const parameters = model.supported_parameters ?? []
      return {
        id: model.id,
        name: model.name ?? model.id,
        contextLength: model.context_length ?? 0,
        maxCompletionTokens: model.top_provider?.max_completion_tokens ?? null,
        promptPricePerMillion: pricePerMillion(model.pricing?.prompt),
        completionPricePerMillion: pricePerMillion(model.pricing?.completion),
        supportsJsonMode:
          parameters.includes('response_format') || parameters.includes('structured_outputs'),
        supportedParameters: parameters,
        reasoning: model.reasoning
          ? {
              mandatory: model.reasoning.mandatory ?? false,
              defaultEnabled: model.reasoning.default_enabled ?? null,
              defaultEffort: model.reasoning.default_effort ?? null,
              supportedEfforts: model.reasoning.supported_efforts ?? []
            }
          : null
      }
    })
    const result: OpenRouterModels = {
      schemaVersion: 3,
      models: models.sort((a, b) => a.name.localeCompare(b.name)),
      fetchedAt: new Date().toISOString(),
      fromCache: false
    }
    await writeJsonAtomic(this.options.cacheFile, result)
    return result
  }

  async testKey(key: string): Promise<KeyTestResult> {
    let response: Response
    try {
      response = await fetch(`${this.baseUrl}/key`, {
        headers: { Authorization: `Bearer ${key}`, 'X-Title': 'ClipForge' },
        signal: AbortSignal.timeout(20_000)
      })
    } catch (error) {
      throw new AppError(
        'OPENROUTER_NETWORK',
        `Could not reach OpenRouter: ${error instanceof Error ? error.message : String(error)}`,
        { cause: error }
      )
    }
    if (!response.ok) {
      throw mapHttpError(response.status, await response.text().catch(() => ''))
    }
    const parsed = RawKeyResponseSchema.safeParse(await response.json())
    if (!parsed.success) {
      throw new AppError('OPENROUTER_KEY_INVALID', 'OpenRouter returned unexpected key data')
    }
    const data = parsed.data.data
    return {
      ok: true,
      label: data?.label ?? null,
      usageUsd: data?.usage ?? null,
      limitUsd: data?.limit ?? null,
      remainingUsd: data?.limit_remaining ?? null,
      isFreeTier: data?.is_free_tier ?? null
    }
  }

  async completeChat(input: {
    key: string
    model: string
    messages: OpenRouterMessage[]
    maxTokens: number
    temperature?: number
    responseFormat?: unknown
    provider?: unknown
    reasoning?: { effort: 'none' | 'minimal' | 'low' | 'medium' | 'high' }
    signal?: AbortSignal
  }): Promise<{
    content: string
    reasoning: string
    provider: string | null
    usage: StreamUsage
  }> {
    let response: Response
    try {
      response = await fetch(`${this.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${input.key}`,
          'Content-Type': 'application/json',
          'X-Title': 'ClipForge'
        },
        body: JSON.stringify({
          model: input.model,
          messages: input.messages,
          stream: false,
          max_tokens: input.maxTokens,
          temperature: input.temperature ?? 0.8,
          ...(input.responseFormat ? { response_format: input.responseFormat } : {}),
          ...(input.provider ? { provider: input.provider } : {}),
          ...(input.reasoning ? { reasoning: input.reasoning } : {})
        }),
        signal: input.signal ?? AbortSignal.timeout(120_000)
      })
    } catch (error) {
      throw new AppError(
        'OPENROUTER_NETWORK',
        `Could not reach OpenRouter: ${error instanceof Error ? error.message : String(error)}`,
        { cause: error }
      )
    }
    if (!response.ok) throw mapHttpError(response.status, await response.text().catch(() => ''))
    const parsed = (await response.json()) as {
      provider?: string | null
      choices?: Array<{
        message?: { content?: string | null; reasoning?: string | null }
      }>
      usage?: { prompt_tokens?: number; completion_tokens?: number; cost?: number }
    }
    const message = parsed.choices?.[0]?.message
    return {
      content: message?.content ?? '',
      reasoning: message?.reasoning ?? '',
      provider: parsed.provider ?? null,
      usage: {
        promptTokens: parsed.usage?.prompt_tokens ?? null,
        completionTokens: parsed.usage?.completion_tokens ?? null,
        costUsd: parsed.usage?.cost ?? null
      }
    }
  }

  async streamChat(input: StreamChatInput): Promise<StreamChatResult> {
    for (let attempt = 0; ; attempt += 1) {
      let response: Response
      try {
        response = await fetch(`${this.baseUrl}/chat/completions`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${input.key}`,
            'Content-Type': 'application/json',
            'X-Title': 'ClipForge'
          },
          body: JSON.stringify({
            model: input.model,
            messages: input.messages,
            stream: true,
            usage: { include: true },
            max_tokens: input.maxTokens,
            temperature: input.temperature ?? 0.4,
            ...(input.reasoning ? { reasoning: input.reasoning } : {})
          }),
          signal: input.signal
        })
      } catch (error) {
        if (input.signal.aborted) throw new Error('Job cancelled', { cause: error })
        throw new AppError(
          'OPENROUTER_NETWORK',
          `Could not reach OpenRouter: ${error instanceof Error ? error.message : String(error)}`,
          { cause: error }
        )
      }

      if ((response.status === 429 || response.status === 408) && attempt === 0) {
        const wait = retryAfterSeconds(response)
        await abortableDelay(wait * 1000, input.signal)
        continue
      }
      if (!response.ok) {
        throw mapHttpError(response.status, await response.text().catch(() => ''))
      }
      if (!response.body) {
        throw new AppError('OPENROUTER_STREAM_ERROR', 'OpenRouter returned no response stream')
      }

      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      const parser = new SseParser()
      let content = ''
      let reasoning = ''
      let finishReason: string | null = null
      let usage: StreamUsage = { promptTokens: null, completionTokens: null, costUsd: null }

      const handleEvents = (events: ReturnType<SseParser['push']>): void => {
        for (const event of events) {
          if (event.type === 'content') {
            content += event.text
            input.onEvent({ kind: 'delta', text: event.text, reasoning: false })
          } else if (event.type === 'reasoning') {
            reasoning += event.text
            input.onEvent({ kind: 'delta', text: event.text, reasoning: true })
          } else if (event.type === 'usage') {
            usage = {
              promptTokens: event.promptTokens,
              completionTokens: event.completionTokens,
              costUsd: event.costUsd
            }
            input.onEvent({ kind: 'usage', usage })
          } else if (event.type === 'finish') {
            finishReason = event.reason
            input.onEvent({ kind: 'finish', reason: event.reason })
          } else if (event.type === 'error') {
            throw new AppError(
              'OPENROUTER_STREAM_ERROR',
              `OpenRouter stream error${event.code ? ` (${event.code})` : ''}: ${event.message}`
            )
          }
        }
      }

      try {
        while (true) {
          const { done, value } = await reader.read()
          if (done) break
          handleEvents(parser.push(decoder.decode(value, { stream: true })))
        }
        handleEvents(parser.flush())
      } catch (error) {
        if (input.signal.aborted) throw new Error('Job cancelled', { cause: error })
        throw error
      } finally {
        reader.releaseLock()
      }
      return { content, reasoning, usage, finishReason }
    }
  }

  private async readAnyCache(): Promise<OpenRouterModels | null> {
    try {
      const cached = await readJsonFile<unknown>(this.options.cacheFile)
      if (!cached) return null
      return { ...OpenRouterModelsSchema.parse(cached), fromCache: true }
    } catch {
      return null
    }
  }
}
