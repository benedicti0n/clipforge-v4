import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { SettingsPatchSchema, SettingsSchema } from '@shared/schemas/settings'
import { SettingsStore } from '@main/stores/settings-store'

let directory: string

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'clipforge-settings-'))
})

afterEach(async () => {
  await rm(directory, { recursive: true, force: true })
})

describe('SettingsSchema defaults', () => {
  it('applies defaults without a settings file', () => {
    const settings = SettingsSchema.parse({
      workspaceDir: '/tmp/projects',
      outputDir: '/tmp/output'
    })
    expect(settings).toEqual({
      schemaVersion: 1,
      workspaceDir: '/tmp/projects',
      outputDir: '/tmp/output',
      uploadMode: 'copy',
      cutPaddingSec: 0,
      theme: 'dark',
      lastProjectId: null,
      whisperModel: 'base',
      keepAudio: false,
      openrouterModel: null,
      favoriteOpenRouterModels: [],
      maxCostPerRequestUsd: 0.05,
      maxPromptPricePerM: 0.6,
      clipsMaxTokens: 16_000,
      captionsMaxTokens: 4_000,
      defaultCaptionPresetId: 'default',
      defaultWatermarkProfileId: null,
      renderConcurrency: 6,
      exportQuality: 'standard',
      captionsModel: null,
      captionPlatforms: ['youtube', 'instagram', 'tiktok', 'linkedin', 'x'],
      captionTone: 'educational',
      captionHashtagCount: 0,
      captionCta: true,
      captionEmojis: 'light',
      captionLanguage: 'auto',
      captionExtraInstructions: ''
    })
  })

  it('does not inject defaults into a partial patch', () => {
    expect(SettingsPatchSchema.parse({ cutPaddingSec: 2 })).toEqual({ cutPaddingSec: 2 })
    expect(SettingsPatchSchema.parse({})).toEqual({})
  })

  it('rejects an unknown theme and out-of-range padding', () => {
    expect(() =>
      SettingsSchema.parse({
        workspaceDir: '/tmp/projects',
        outputDir: '/tmp/output',
        theme: 'neon'
      })
    ).toThrow()
    expect(() =>
      SettingsSchema.parse({
        workspaceDir: '/tmp/projects',
        outputDir: '/tmp/output',
        cutPaddingSec: 90
      })
    ).toThrow()
  })
})

describe('SettingsStore', () => {
  it('creates defaults and persists updates atomically', async () => {
    const file = join(directory, 'settings.json')
    const store = new SettingsStore(file, {
      workspaceDir: join(directory, 'projects'),
      outputDir: join(directory, 'output')
    })
    await store.init()
    expect(store.get().theme).toBe('dark')

    await store.update({ theme: 'light', cutPaddingSec: 1.5, uploadMode: 'reference' })
    const raw = JSON.parse(await readFile(file, 'utf8')) as Record<string, unknown>
    expect(raw.theme).toBe('light')
    expect(raw.cutPaddingSec).toBe(1.5)
    expect(raw.uploadMode).toBe('reference')

    const reopened = new SettingsStore(file, {
      workspaceDir: join(directory, 'projects'),
      outputDir: join(directory, 'output')
    })
    await reopened.init()
    expect(reopened.get().theme).toBe('light')
  })

  it('tracks the last project id', async () => {
    const store = new SettingsStore(join(directory, 'settings.json'), {
      workspaceDir: join(directory, 'projects'),
      outputDir: join(directory, 'output')
    })
    await store.init()
    await store.setLastProjectId('abc123')
    expect(store.get().lastProjectId).toBe('abc123')
    await store.setLastProjectId(null)
    expect(store.get().lastProjectId).toBeNull()
  })
})
