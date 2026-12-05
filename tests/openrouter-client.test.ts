import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { OpenRouterClient } from '@main/services/openrouter'
import { startFakeOpenRouter, type FakeOpenRouter } from './helpers/fake-openrouter'

let directory: string
let fake: FakeOpenRouter
let client: OpenRouterClient

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'clipforge-openrouter-'))
  fake = await startFakeOpenRouter()
  client = new OpenRouterClient({
    cacheFile: join(directory, 'models.json'),
    baseUrl: fake.url
  })
})

afterEach(async () => {
  await fake.close()
  await rm(directory, { recursive: true, force: true })
})

describe('OpenRouterClient', () => {
  it('loads models defensively and converts per-token prices to per-million', async () => {
    const result = await client.getModels()
    expect(result.fromCache).toBe(false)
    const model = result.models.find((entry) => entry.id === 'fake/cheap')
    expect(model).toMatchObject({
      name: 'Fake Cheap Model',
      contextLength: 128_000,
      maxCompletionTokens: 4_096,
      promptPricePerMillion: 0.1,
      completionPricePerMillion: 0.2,
      supportsJsonMode: true
    })

    const cached = await new OpenRouterClient({
      cacheFile: join(directory, 'models.json'),
      baseUrl: fake.url
    }).getModels()
    expect(cached.fromCache).toBe(true)
  })

  it('tests a key against /key', async () => {
    await expect(client.testKey('sk-or-fake')).resolves.toEqual({
      ok: true,
      label: 'Fake test key',
      usageUsd: 0.0123,
      limitUsd: 10,
      remainingUsd: 9.9877,
      isFreeTier: false
    })
  })

  it('streams content, usage and finish events', async () => {
    const events: string[] = []
    const result = await client.streamChat({
      key: 'sk-or-fake',
      model: 'fake/cheap',
      messages: [{ role: 'user', content: 'make clips' }],
      maxTokens: 1_000,
      signal: new AbortController().signal,
      onEvent: (event) => {
        if (event.kind === 'delta') events.push(event.text)
        if (event.kind === 'usage') events.push(`usage:${event.usage.costUsd}`)
        if (event.kind === 'finish') events.push(`finish:${event.reason}`)
      }
    })
    expect(result.content).toContain('Creative Commons basics')
    expect(result.usage).toEqual({ promptTokens: 100, completionTokens: 50, costUsd: 0.0001 })
    expect(result.finishReason).toBe('stop')
    expect(events.join('')).toContain('finish:stop')
  })

  it('retries a 429 once', async () => {
    const result = await client.streamChat({
      key: 'sk-or-fake',
      model: 'fake/rate-limit',
      messages: [{ role: 'user', content: 'hello' }],
      maxTokens: 100,
      signal: new AbortController().signal,
      onEvent: () => undefined
    })
    expect(result.content).toContain('Creative Commons basics')
    expect(fake.streamAttempts()).toBe(2)
  })

  it('completes non-streamed caption JSON requests', async () => {
    const result = await client.completeChat({
      key: 'sk-or-fake',
      model: 'fake/cheap',
      messages: [{ role: 'user', content: 'captions' }],
      maxTokens: 500,
      responseFormat: { type: 'json_object' }
    })
    expect(JSON.parse(result.content)).toMatchObject({ youtube: { title: 'A clean hook' } })
    expect(result.usage).toEqual({ promptTokens: 300, completionTokens: 120, costUsd: 0.0002 })
  })

  it('maps bad keys to a clear AppError', async () => {
    await expect(
      client.streamChat({
        key: 'bad',
        model: 'fake/unauthorized',
        messages: [{ role: 'user', content: 'hello' }],
        maxTokens: 100,
        signal: new AbortController().signal,
        onEvent: () => undefined
      })
    ).rejects.toMatchObject({ code: 'OPENROUTER_UNAUTHORIZED' })
  })

  it.each([
    ['fake/credits', 'OPENROUTER_CREDITS'],
    ['fake/forbidden', 'OPENROUTER_FORBIDDEN'],
    ['fake/provider', 'OPENROUTER_PROVIDER']
  ])('maps %s to %s', async (model, code) => {
    await expect(
      client.streamChat({
        key: 'sk-or-fake',
        model,
        messages: [{ role: 'user', content: 'hello' }],
        maxTokens: 100,
        signal: new AbortController().signal,
        onEvent: () => undefined
      })
    ).rejects.toMatchObject({ code })
  })

  it('maps an unreachable base URL to OPENROUTER_NETWORK', async () => {
    const dead = await startFakeOpenRouter()
    const deadUrl = dead.url
    await dead.close()
    const offline = new OpenRouterClient({
      cacheFile: join(directory, 'offline.json'),
      baseUrl: deadUrl
    })
    await expect(
      offline.streamChat({
        key: 'sk-or-fake',
        model: 'fake/cheap',
        messages: [{ role: 'user', content: 'hello' }],
        maxTokens: 100,
        signal: new AbortController().signal,
        onEvent: () => undefined
      })
    ).rejects.toMatchObject({ code: 'OPENROUTER_NETWORK' })
  })
})
