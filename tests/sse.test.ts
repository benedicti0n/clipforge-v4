import { describe, expect, it } from 'vitest'
import { SseParser } from '@shared/openrouter/sse'

describe('SseParser', () => {
  it('handles a JSON event split across chunks', () => {
    const parser = new SseParser()
    expect(parser.push('data: {"choices":[{"delta":{"content":"Hel')).toEqual([])
    expect(parser.push('lo"}}]}\n\n')).toEqual([{ type: 'content', text: 'Hello' }])
  })

  it('ignores comment lines and parses multiple events', () => {
    const parser = new SseParser()
    const events = parser.push(
      ': OPENROUTER PROCESSING\n\ndata: {"choices":[{"delta":{"content":"A"}}]}\n\ndata: {"choices":[{"delta":{"reasoning":"thinking"}}]}\n\n'
    )
    expect(events).toEqual([
      { type: 'content', text: 'A' },
      { type: 'reasoning', text: 'thinking' }
    ])
  })

  it('parses usage and finish chunks', () => {
    const parser = new SseParser()
    const events = parser.push(
      'data: {"choices":[{"delta":{},"finish_reason":"stop"}],"usage":{"prompt_tokens":10,"completion_tokens":20,"cost":0.001}}\n\n'
    )
    expect(events).toEqual([
      { type: 'finish', reason: 'stop' },
      { type: 'usage', promptTokens: 10, completionTokens: 20, costUsd: 0.001 }
    ])
  })

  it('handles [DONE], multi-line data and error objects', () => {
    const parser = new SseParser()
    expect(parser.push('data: [DONE]\n\n')).toEqual([{ type: 'done' }])
    const multiline = new SseParser()
    expect(multiline.push('data: {"choices":\ndata: [{"delta":{"content":"B"}}]}\n\n')).toEqual([
      { type: 'content', text: 'B' }
    ])
    const errorParser = new SseParser()
    expect(errorParser.push('data: {"error":{"code":429,"message":"slow down"}}\n\n')).toEqual([
      { type: 'error', code: '429', message: 'slow down' }
    ])
  })

  it('flushes a final unterminated event', () => {
    const parser = new SseParser()
    parser.push('data: {"choices":[{"delta":{"content":"tail"}}]}')
    expect(parser.flush()).toEqual([{ type: 'content', text: 'tail' }])
  })
})
