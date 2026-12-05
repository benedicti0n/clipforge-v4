import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'

export interface FakeOpenRouter {
  url: string
  close: () => Promise<void>
  streamAttempts: () => number
}

const clipJson = JSON.stringify([
  {
    startTime: '00:00:02,000',
    endTime: '00:01:50,000',
    totalDuration: '00:01:48,000',
    topic: 'Creative Commons basics',
    transcriptionPart: 'This video will introduce you to creative commons licenses',
    viralityScore: 8,
    valueScore: 9,
    contentType: 'education',
    viewerValue: 'You will understand how Creative Commons licenses make copyright easier to use.'
  }
])

function modelsResponse(): string {
  return JSON.stringify({
    data: [
      {
        id: 'fake/cheap',
        name: 'Fake Cheap Model',
        context_length: 128_000,
        pricing: { prompt: '0.0000001', completion: '0.0000002' },
        top_provider: { max_completion_tokens: 4_096 },
        supported_parameters: ['response_format', 'temperature']
      },
      {
        id: 'fake/rate-limit',
        name: 'Fake Rate Limited',
        context_length: 128_000,
        pricing: { prompt: '0.0000001', completion: '0.0000002' },
        top_provider: { max_completion_tokens: 4_096 },
        supported_parameters: []
      },
      {
        id: 'fake/truncated',
        name: 'Fake Truncated',
        context_length: 128_000,
        pricing: { prompt: '0.0000001', completion: '0.0000002' },
        top_provider: { max_completion_tokens: 4_096 },
        supported_parameters: []
      },
      {
        id: 'fake/bad-json',
        name: 'Fake Bad JSON',
        context_length: 128_000,
        pricing: { prompt: '0.0000001', completion: '0.0000002' },
        top_provider: { max_completion_tokens: 4_096 },
        supported_parameters: []
      }
    ]
  })
}

/** Local OpenRouter-compatible server used when no real API key is available. */
export async function startFakeOpenRouter(): Promise<FakeOpenRouter> {
  let attempts = 0
  let badJsonAttempts = 0

  const server: Server = createServer((request, response) => {
    const url = request.url ?? ''
    if (url.startsWith('/api/v1/models')) {
      response.writeHead(200, { 'Content-Type': 'application/json' })
      response.end(modelsResponse())
      return
    }
    if (url.startsWith('/api/v1/key')) {
      response.writeHead(200, { 'Content-Type': 'application/json' })
      response.end(
        JSON.stringify({
          data: {
            label: 'Fake test key',
            usage: 0.0123,
            limit: 10,
            limit_remaining: 9.9877,
            is_free_tier: false
          }
        })
      )
      return
    }
    if (url.startsWith('/api/v1/chat/completions')) {
      attempts += 1
      let body = ''
      request.on('data', (chunk) => {
        body += chunk
      })
      request.on('end', () => {
        const model = (() => {
          try {
            return (JSON.parse(body) as { model?: string }).model ?? ''
          } catch {
            return ''
          }
        })()
        if (model === 'fake/rate-limit' && attempts === 1) {
          response.writeHead(429, { 'Retry-After': '0.2', 'Content-Type': 'application/json' })
          response.end('{"error":{"message":"rate limited"}}')
          return
        }
        const status = (
          {
            'fake/credits': 402,
            'fake/forbidden': 403,
            'fake/provider': 500
          } as Record<string, number>
        )[model]
        if (status) {
          response.writeHead(status, { 'Content-Type': 'application/json' })
          response.end('{"error":{"message":"fake failure"}}')
          return
        }
        if (model === 'fake/unauthorized') {
          response.writeHead(401, { 'Content-Type': 'application/json' })
          response.end('{"error":{"message":"bad key"}}')
          return
        }
        const stream = (() => {
          try {
            return (JSON.parse(body) as { stream?: boolean }).stream !== false
          } catch {
            return true
          }
        })()
        if (!stream) {
          const captions = {
            youtube: { title: 'A clean hook', description: 'What you learn.\n\n#one #two' },
            instagram: { caption: 'Clean caption', hashtags: ['#one', '#two'] },
            tiktok: { caption: 'Punchy', hashtags: ['#one', '#two'] },
            linkedin: { post: 'A thoughtful post.' },
            x: { post: 'One sharp line' }
          }
          const content =
            model === 'fake/captions-malformed' ? 'not json at all' : JSON.stringify(captions)
          response.writeHead(200, { 'Content-Type': 'application/json' })
          response.end(
            JSON.stringify({
              choices: [{ message: { content } }],
              usage: { prompt_tokens: 300, completion_tokens: 120, cost: 0.0002 }
            })
          )
          return
        }
        response.writeHead(200, {
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache',
          Connection: 'keep-alive'
        })
        const content =
          model === 'fake/bad-json' && badJsonAttempts++ === 0 ? 'not a json array' : clipJson
        const finish = model === 'fake/truncated' ? 'length' : 'stop'
        const events = [
          `data: ${JSON.stringify({ choices: [{ delta: { content: content.slice(0, 20) } }] })}\n\n`,
          `data: ${JSON.stringify({
            choices: [{ delta: { content: content.slice(20) }, finish_reason: finish }]
          })}\n\n`,
          `data: ${JSON.stringify({
            choices: [],
            usage: { prompt_tokens: 100, completion_tokens: 50, cost: 0.0001 }
          })}\n\n`,
          'data: [DONE]\n\n'
        ]
        let index = 0
        const writeNext = (): void => {
          if (index >= events.length) {
            response.end()
            return
          }
          response.write(events[index]!)
          index += 1
          setImmediate(writeNext)
        }
        writeNext()
      })
      return
    }
    response.writeHead(404)
    response.end()
  })

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address() as AddressInfo
  return {
    url: `http://127.0.0.1:${address.port}/api/v1`,
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve())
      }),
    streamAttempts: () => attempts
  }
}
