import { copyFile, mkdir, readFile, stat } from 'node:fs/promises'
import { extname, join } from 'node:path'
import { nanoid } from 'nanoid'
import { AppError } from '@shared/errors'
import {
  WatermarkProfilesFileSchema,
  type WatermarkConfig,
  type WatermarkProfile
} from '@shared/schemas/studio'
import { ensureFreeSpace } from '../disk'
import { writeJsonAtomic } from '../../stores/json-file'
import type { SettingsStore } from '../../stores/settings-store'

export interface WatermarkStoreDeps {
  userDataDir: string
  watermarksDir: string
  profilesFile: string
  settings: SettingsStore
}

const IMAGE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.svg'])

export class WatermarkStore {
  constructor(private readonly deps: WatermarkStoreDeps) {}

  async listProfiles(): Promise<WatermarkProfile[]> {
    try {
      const parsed = WatermarkProfilesFileSchema.parse(
        JSON.parse(await readFile(this.deps.profilesFile, 'utf8'))
      )
      return parsed.profiles
    } catch {
      return []
    }
  }

  async saveProfile(input: {
    id?: string | null
    name: string
    config: WatermarkConfig
  }): Promise<WatermarkProfile> {
    const profiles = await this.listProfiles()
    const id = input.id ?? `wm-${nanoid(8)}`
    const profile: WatermarkProfile = {
      id,
      name: input.name.trim(),
      config: input.config
    }
    if (!profile.name) throw new AppError('INVALID_WATERMARK_NAME', 'Watermark name is required')
    const next = profiles.some((entry) => entry.id === id)
      ? profiles.map((entry) => (entry.id === id ? profile : entry))
      : [...profiles, profile]
    await writeJsonAtomic(this.deps.profilesFile, {
      profiles: next,
      updatedAt: new Date().toISOString()
    })
    return profile
  }

  async deleteProfile(id: string): Promise<WatermarkProfile[]> {
    const profiles = await this.listProfiles()
    const next = profiles.filter((profile) => profile.id !== id)
    await writeJsonAtomic(this.deps.profilesFile, {
      profiles: next,
      updatedAt: new Date().toISOString()
    })
    if (this.deps.settings.get().defaultWatermarkProfileId === id) {
      await this.deps.settings.update({ defaultWatermarkProfileId: null })
    }
    return next
  }

  async setDefault(id: string | null): Promise<WatermarkProfile[]> {
    const profiles = await this.listProfiles()
    if (id && !profiles.some((profile) => profile.id === id)) {
      throw new AppError('WATERMARK_NOT_FOUND', 'That watermark profile was not found')
    }
    await this.deps.settings.update({ defaultWatermarkProfileId: id })
    return profiles
  }

  async importImage(filePath: string): Promise<string> {
    const extension = extname(filePath).toLowerCase()
    if (!IMAGE_EXTENSIONS.has(extension)) {
      throw new AppError(
        'INVALID_WATERMARK_IMAGE',
        'Choose a PNG, JPG, WebP or SVG watermark image'
      )
    }
    const size = await stat(filePath).then((entry) => entry.size)
    await mkdir(this.deps.watermarksDir, { recursive: true })
    await ensureFreeSpace(this.deps.watermarksDir, size, 50 * 1024 * 1024)
    const target = join(this.deps.watermarksDir, `wm-${nanoid(10)}${extension}`)
    await copyFile(filePath, target)
    return target
  }
}
