import { mkdir, rename } from 'node:fs/promises'
import { dirname } from 'node:path'
import { AppError } from '@shared/errors'
import { SecretNameSchema, type SecretSummary } from '@shared/schemas/secrets'
import { readJsonFile, writeJsonAtomic } from './json-file'

export interface Encryptor {
  isAvailable(): boolean
  encryptString(value: string): Buffer
  decryptString(value: Buffer): string
}

interface StoredSecret {
  ciphertext: string
}

interface SecretsFile {
  version: 1
  active: string | null
  entries: Record<string, StoredSecret>
}

function emptyFile(): SecretsFile {
  return { version: 1, active: null, entries: {} }
}

export class SecretStore {
  private data: SecretsFile | null = null

  constructor(
    readonly file: string,
    private readonly encryptor: Encryptor
  ) {}

  async init(): Promise<void> {
    await mkdir(dirname(this.file), { recursive: true })
    try {
      const stored = await readJsonFile<SecretsFile>(this.file)
      this.data = stored && stored.version === 1 && stored.entries ? stored : emptyFile()
    } catch (error) {
      const backup = `${this.file}.corrupt-${Date.now()}`
      await rename(this.file, backup).catch(() => undefined)
      console.warn(`[secrets] could not read ${this.file}; backed up to ${backup}`, error)
      this.data = emptyFile()
    }
  }

  async list(): Promise<SecretSummary[]> {
    const data = this.requireData()
    return Object.entries(data.entries)
      .map(([name, entry]) => ({
        name,
        last4: this.decrypt(entry).slice(-4),
        active: data.active === name
      }))
      .sort((a, b) => a.name.localeCompare(b.name))
  }

  async add(name: string, value: string): Promise<SecretSummary[]> {
    const parsedName = SecretNameSchema.safeParse(name)
    if (!parsedName.success) {
      throw new AppError('INVALID_SECRET_NAME', parsedName.error.issues[0]?.message ?? 'Bad name')
    }
    if (!value) {
      throw new AppError('INVALID_SECRET', 'The secret value cannot be empty')
    }
    this.assertEncryptionAvailable()

    const data = this.requireData()
    data.entries[parsedName.data] = {
      ciphertext: this.encryptor.encryptString(value).toString('base64')
    }
    if (!data.active) {
      data.active = parsedName.data
    }
    await this.save()
    return this.list()
  }

  async remove(name: string): Promise<SecretSummary[]> {
    const data = this.requireData()
    delete data.entries[name]
    if (data.active === name) {
      data.active = Object.keys(data.entries)[0] ?? null
    }
    await this.save()
    return this.list()
  }

  async setActive(name: string | null): Promise<SecretSummary[]> {
    const data = this.requireData()
    if (name !== null && !data.entries[name]) {
      throw new AppError('SECRET_NOT_FOUND', `No stored secret named "${name}"`)
    }
    data.active = name
    await this.save()
    return this.list()
  }

  /** Main-process only. Never exposed to the renderer. */
  async getActive(): Promise<{ name: string; value: string } | null> {
    const data = this.requireData()
    if (!data.active) return null
    const entry = data.entries[data.active]
    if (!entry) return null
    return { name: data.active, value: this.decrypt(entry) }
  }

  private decrypt(entry: StoredSecret): string {
    this.assertEncryptionAvailable()
    return this.encryptor.decryptString(Buffer.from(entry.ciphertext, 'base64'))
  }

  private assertEncryptionAvailable(): void {
    if (!this.encryptor.isAvailable()) {
      throw new AppError(
        'KEYCHAIN_UNAVAILABLE',
        'safeStorage is not available. Unlock the macOS keychain and try again.'
      )
    }
  }

  private async save(): Promise<void> {
    await writeJsonAtomic(this.file, this.requireData())
  }

  private requireData(): SecretsFile {
    if (!this.data) {
      throw new AppError('SECRETS_NOT_READY', 'SecretStore has not been initialised')
    }
    return this.data
  }
}
