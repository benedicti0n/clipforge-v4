import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { WatermarkConfig } from '@shared/schemas/studio'
import { WatermarkStore } from '@main/services/watermark'
import type { SettingsStore } from '@main/stores/settings-store'

const config: WatermarkConfig = {
  type: 'text',
  imagePath: null,
  text: 'ClipForge',
  fontFamily: 'Montserrat',
  fontWeight: 800,
  color: '#FFFFFF',
  strokeColor: '#000000',
  strokeEnabled: false,
  strokeWidth: 2,
  shadow: null,
  position: 'bottom-right',
  marginPercent: 5,
  sizePercent: 4,
  opacity: 0.8
}

let root: string
let store: WatermarkStore
let defaultId: string | null

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'clipforge-watermarks-'))
  defaultId = null
  const settings = {
    get: () => ({ defaultWatermarkProfileId: defaultId }),
    update: vi.fn(async (patch: { defaultWatermarkProfileId?: string | null }) => {
      if (patch.defaultWatermarkProfileId !== undefined) {
        defaultId = patch.defaultWatermarkProfileId
      }
    })
  }
  store = new WatermarkStore({
    userDataDir: root,
    watermarksDir: join(root, 'watermarks'),
    profilesFile: join(root, 'watermark-profiles.json'),
    settings: settings as unknown as SettingsStore
  })
})

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('WatermarkStore', () => {
  it('saves, renames, lists and deletes profiles', async () => {
    const saved = await store.saveProfile({ name: 'Brand', config })
    expect(saved.id.startsWith('wm-')).toBe(true)
    expect((await store.listProfiles()).map((profile) => profile.name)).toEqual(['Brand'])
    const renamed = await store.saveProfile({ id: saved.id, name: 'Brand 2', config })
    expect(renamed.name).toBe('Brand 2')
    expect((await store.listProfiles())[0]?.name).toBe('Brand 2')
    await store.deleteProfile(saved.id)
    expect(await store.listProfiles()).toEqual([])
    const raw = JSON.parse(await readFile(join(root, 'watermark-profiles.json'), 'utf8'))
    expect(raw.profiles).toEqual([])
  })

  it('sets and clears the default profile', async () => {
    const saved = await store.saveProfile({ name: 'Default', config })
    await store.setDefault(saved.id)
    expect(defaultId).toBe(saved.id)
    await store.setDefault(null)
    expect(defaultId).toBeNull()
    await expect(store.setDefault('missing')).rejects.toThrow('not found')
  })

  it('resets the default when its profile is deleted', async () => {
    const saved = await store.saveProfile({ name: 'Default', config })
    await store.setDefault(saved.id)
    await store.deleteProfile(saved.id)
    expect(defaultId).toBeNull()
  })

  it('imports a supported image into the watermarks folder', async () => {
    const source = join(root, 'logo.png')
    await writeFile(source, 'not-a-real-png')
    const copied = await store.importImage(source)
    expect(copied.startsWith(join(root, 'watermarks'))).toBe(true)
    expect(copied.endsWith('.png')).toBe(true)
    expect(await readFile(copied, 'utf8')).toBe('not-a-real-png')
    await expect(store.importImage(join(root, 'logo.txt'))).rejects.toThrow('PNG')
  })
})
