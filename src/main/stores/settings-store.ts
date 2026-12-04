import { mkdir, rename } from 'node:fs/promises'
import { dirname } from 'node:path'
import { AppError } from '@shared/errors'
import { SettingsSchema, type Settings, type SettingsPatch } from '@shared/schemas/settings'
import { readJsonFile, writeJsonAtomic } from './json-file'

export interface SettingsDefaults {
  workspaceDir: string
  outputDir: string
}

function withoutUndefined(patch: SettingsPatch): Record<string, unknown> {
  return Object.fromEntries(Object.entries(patch).filter(([, value]) => value !== undefined))
}

export class SettingsStore {
  private current: Settings | null = null

  constructor(
    readonly file: string,
    private readonly defaults: SettingsDefaults
  ) {}

  async init(): Promise<Settings> {
    await mkdir(dirname(this.file), { recursive: true })

    let stored: unknown = null
    try {
      stored = await readJsonFile<unknown>(this.file)
    } catch (error) {
      const backup = `${this.file}.corrupt-${Date.now()}`
      await rename(this.file, backup).catch(() => undefined)
      console.warn(`[settings] could not read ${this.file}; backed up to ${backup}`, error)
    }

    const base = SettingsSchema.parse({
      workspaceDir: this.defaults.workspaceDir,
      outputDir: this.defaults.outputDir
    })

    let next = base
    if (stored && typeof stored === 'object') {
      try {
        next = SettingsSchema.parse({ ...base, ...(stored as Record<string, unknown>) })
      } catch (error) {
        const backup = `${this.file}.corrupt-${Date.now()}`
        await rename(this.file, backup).catch(() => undefined)
        console.warn(`[settings] invalid settings; backed up to ${backup}`, error)
      }
    }

    this.current = next
    await this.ensureDirectories(next)
    await writeJsonAtomic(this.file, next)
    return next
  }

  get(): Settings {
    if (!this.current) {
      throw new AppError('SETTINGS_NOT_READY', 'Settings have not been initialised')
    }
    return { ...this.current }
  }

  async update(patch: SettingsPatch): Promise<Settings> {
    const current = this.get()
    const merged = {
      ...current,
      ...withoutUndefined(patch),
      schemaVersion: 1
    }
    const parsed = SettingsSchema.parse(merged)
    await this.ensureDirectories(parsed)
    await writeJsonAtomic(this.file, parsed)
    this.current = parsed
    return { ...parsed }
  }

  async setLastProjectId(id: string | null): Promise<Settings> {
    return this.update({ lastProjectId: id })
  }

  private async ensureDirectories(settings: Settings): Promise<void> {
    await Promise.all([
      mkdir(settings.workspaceDir, { recursive: true }),
      mkdir(settings.outputDir, { recursive: true })
    ])
  }
}
