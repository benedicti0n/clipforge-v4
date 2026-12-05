import { randomBytes } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises'
import { basename, extname, join } from 'node:path'
import { AppError } from '@shared/errors'
import {
  PromptSummarySchema,
  type PromptBucket,
  type PromptFile,
  type PromptLibrary
} from '@shared/clips/schema'
import {
  parseFrontMatter,
  PromptFrontMatterSchema,
  toFrontMatter
} from '@shared/prompts/frontmatter'

export interface PromptStoreOptions {
  builtinDir: string
  customDir: string
}

async function writeTextAtomic(file: string, text: string): Promise<void> {
  const temporary = `${file}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`
  await writeFile(temporary, text, 'utf8')
  await rename(temporary, file)
}

function validateId(id: string): void {
  if (!/^[A-Za-z0-9_-]{3,80}$/.test(id)) {
    throw new AppError('INVALID_PROMPT_ID', 'Invalid prompt id')
  }
}

export class PromptStore {
  constructor(private readonly options: PromptStoreOptions) {}

  async list(): Promise<PromptLibrary> {
    const builtins = await this.loadBuiltins()
    const custom = await this.loadCustom()
    const prompts = [...builtins, ...custom].map((prompt) => PromptSummarySchema.parse(prompt))
    return {
      prompts: prompts.sort(
        (a, b) =>
          a.bucket.localeCompare(b.bucket) ||
          b.version - a.version ||
          Number(a.builtin) - Number(b.builtin) ||
          a.name.localeCompare(b.name)
      ),
      contract: await this.readContract()
    }
  }

  async get(id: string): Promise<PromptFile> {
    const builtin = await this.loadBuiltins()
    const found = builtin.find((prompt) => prompt.id === id)
    if (found) return found
    const custom = await this.loadCustom()
    const customFound = custom.find((prompt) => prompt.id === id)
    if (customFound) return customFound
    throw new AppError('PROMPT_NOT_FOUND', `Prompt "${id}" was not found`)
  }

  async saveCustom(input: {
    id?: string | null
    name: string
    bucket: PromptBucket
    content: string
  }): Promise<PromptFile> {
    await mkdir(this.options.customDir, { recursive: true })
    const id = input.id ?? `custom-${randomBytes(5).toString('hex')}`
    validateId(id)
    if (!id.startsWith('custom-')) {
      throw new AppError('PROMPT_READ_ONLY', 'Built-in prompts are read-only')
    }
    const existing = await this.loadCustom().then((prompts) =>
      prompts.find((prompt) => prompt.id === id)
    )
    const version = existing?.version ?? 1
    const file = join(this.options.customDir, `${id}.md`)
    const content = toFrontMatter(
      {
        id,
        name: input.name.trim(),
        bucket: input.bucket,
        version: String(version)
      },
      input.content
    )
    await writeTextAtomic(file, content)
    return this.get(id)
  }

  async deleteCustom(id: string): Promise<PromptLibrary> {
    if (!id.startsWith('custom-')) {
      throw new AppError('PROMPT_READ_ONLY', 'Built-in prompts cannot be deleted')
    }
    validateId(id)
    await rm(join(this.options.customDir, `${id}.md`), { force: true })
    return this.list()
  }

  async importCustom(filePath: string): Promise<PromptFile> {
    const extension = extname(filePath).toLowerCase()
    if (extension !== '.md' && extension !== '.txt') {
      throw new AppError('INVALID_PROMPT_FILE', 'Choose a .md or .txt prompt file')
    }
    const text = await readFile(filePath, 'utf8')
    const parsed = parseFrontMatter(text)
    const name = parsed.meta.name?.trim() || basename(filePath, extension)
    const bucket = ['short', 'medium', 'long'].includes(parsed.meta.bucket ?? '')
      ? (parsed.meta.bucket as PromptBucket)
      : 'short'
    const content = parsed.content || text.trim()
    return this.saveCustom({ id: null, name, bucket, content })
  }

  async readContract(): Promise<string> {
    return readFile(join(this.options.builtinDir, 'contract.md'), 'utf8')
  }

  async readCaptionsPrompt(): Promise<string> {
    const v2 = join(this.options.builtinDir, 'captions-v2.md')
    if (existsSync(v2)) return readFile(v2, 'utf8')
    return readFile(join(this.options.builtinDir, 'captions-v1.md'), 'utf8')
  }

  private async loadBuiltins(): Promise<PromptFile[]> {
    if (!existsSync(this.options.builtinDir)) return []
    const names = (await readdir(this.options.builtinDir)).filter(
      (name) => name.endsWith('.md') && name !== 'contract.md' && name !== 'README.md'
    )
    const prompts: PromptFile[] = []
    for (const name of names) {
      const text = await readFile(join(this.options.builtinDir, name), 'utf8')
      const parsed = parseFrontMatter(text)
      if (parsed.meta.kind === 'captions') continue
      const meta = PromptFrontMatterSchema.safeParse(parsed.meta)
      if (!meta.success) continue
      prompts.push({
        id: meta.data.id,
        name: meta.data.name,
        bucket: meta.data.bucket,
        version: meta.data.version,
        builtin: true,
        path: null,
        content: parsed.content
      })
    }
    return prompts
  }

  private async loadCustom(): Promise<PromptFile[]> {
    if (!existsSync(this.options.customDir)) return []
    const names = (await readdir(this.options.customDir)).filter((name) => name.endsWith('.md'))
    const prompts: PromptFile[] = []
    for (const name of names) {
      try {
        const filePath = join(this.options.customDir, name)
        const text = await readFile(filePath, 'utf8')
        const parsed = parseFrontMatter(text)
        const meta = PromptFrontMatterSchema.safeParse(parsed.meta)
        if (!meta.success) continue
        prompts.push({
          id: meta.data.id,
          name: meta.data.name,
          bucket: meta.data.bucket,
          version: meta.data.version,
          builtin: false,
          path: filePath,
          content: parsed.content
        })
      } catch {
        // Ignore unreadable custom prompt files.
      }
    }
    return prompts
  }
}

export function findPromptsDir(appPath: string, resourcesPath: string): string {
  const candidates = [
    join(appPath, 'resources', 'prompts'),
    join(resourcesPath, 'prompts'),
    join(resourcesPath, 'resources', 'prompts')
  ]
  return candidates.find((candidate) => existsSync(candidate)) ?? candidates[0]!
}
