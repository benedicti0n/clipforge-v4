export type SseEvent =
  | { type: 'content'; text: string }
  | { type: 'reasoning'; text: string }
  | {
      type: 'usage'
      promptTokens: number | null
      completionTokens: number | null
      costUsd: number | null
    }
  | { type: 'finish'; reason: string | null }
  | { type: 'error'; code: string | null; message: string }
  | { type: 'done' }

interface DeltaShape {
  content?: string | null
  reasoning?: string | null
}

interface UsageShape {
  prompt_tokens?: number
  completion_tokens?: number
  cost?: number
}

interface ChunkShape {
  choices?: Array<{ delta?: DeltaShape; finish_reason?: string | null }>
  usage?: UsageShape
  error?: { code?: number | string; message?: string }
}

/**
 * Incremental SSE decoder for OpenRouter. Handles chunks that split mid-line or mid-event,
 * comments, usage/final chunks, `[DONE]` and mid-stream error objects.
 */
export class SseParser {
  private buffer = ''
  private dataLines: string[] = []

  push(chunk: string): SseEvent[] {
    this.buffer += chunk
    const lines = this.buffer.split(/\r?\n/)
    this.buffer = lines.pop() ?? ''
    const events: SseEvent[] = []
    for (const line of lines) events.push(...this.processLine(line))
    return events
  }

  flush(): SseEvent[] {
    const events: SseEvent[] = []
    if (this.buffer) {
      events.push(...this.processLine(this.buffer))
      this.buffer = ''
    }
    events.push(...this.dispatch())
    return events
  }

  private processLine(line: string): SseEvent[] {
    if (line === '') return this.dispatch()
    if (line.startsWith(':')) return []
    if (!line.startsWith('data:')) return []
    const data = line.slice(5).trimStart()
    if (data === '[DONE]') {
      return [{ type: 'done' }]
    }
    this.dataLines.push(data)
    return []
  }

  private dispatch(): SseEvent[] {
    if (this.dataLines.length === 0) return []
    const payload = this.dataLines.join('\n')
    this.dataLines = []
    let parsed: ChunkShape
    try {
      parsed = JSON.parse(payload) as ChunkShape
    } catch {
      return []
    }

    const events: SseEvent[] = []
    if (parsed.error) {
      events.push({
        type: 'error',
        code: parsed.error.code === undefined ? null : String(parsed.error.code),
        message: parsed.error.message ?? 'OpenRouter stream error'
      })
    }
    const choice = parsed.choices?.[0]
    if (choice?.delta?.content) events.push({ type: 'content', text: choice.delta.content })
    if (choice?.delta?.reasoning) {
      events.push({ type: 'reasoning', text: choice.delta.reasoning })
    }
    if (choice?.finish_reason !== undefined) {
      events.push({ type: 'finish', reason: choice.finish_reason ?? null })
    }
    if (parsed.usage) {
      events.push({
        type: 'usage',
        promptTokens: parsed.usage.prompt_tokens ?? null,
        completionTokens: parsed.usage.completion_tokens ?? null,
        costUsd: typeof parsed.usage.cost === 'number' ? parsed.usage.cost : null
      })
    }
    return events
  }
}
