import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  composeSystemPrompt,
  fillPromptVariables,
  formatDurationHms,
  parseFrontMatter,
  toFrontMatter
} from '@shared/prompts/frontmatter'
import { PromptStore } from '@main/services/prompt-store'

const builtinDir = join(process.cwd(), 'resources', 'prompts')
let customDir: string
let store: PromptStore

beforeEach(async () => {
  customDir = await mkdtemp(join(tmpdir(), 'clipforge-prompts-'))
  store = new PromptStore({ builtinDir, customDir })
})

afterEach(async () => {
  await rm(customDir, { recursive: true, force: true })
})

describe('front matter and variables', () => {
  it('parses the built-in prompt front matter', async () => {
    const parsed = parseFrontMatter(await readFile(join(builtinDir, 'short-v1.md'), 'utf8'))
    expect(parsed.meta).toMatchObject({
      id: 'builtin-short-v1',
      bucket: 'short',
      version: '1'
    })
    expect(parsed.content).toContain('senior podcast editor')
  })

  it('round-trips custom front matter', () => {
    const text = toFrontMatter({ id: 'custom-x', name: 'X', bucket: 'long', version: '2' }, 'Body')
    expect(parseFrontMatter(text)).toEqual({
      meta: { id: 'custom-x', name: 'X', bucket: 'long', version: '2' },
      content: 'Body'
    })
  })

  it('fills prompt variables and appends the contract', () => {
    expect(
      fillPromptVariables('{{videoTitle}} · {{videoDuration}} · {{language}} · {{maxClips}}', {
        videoTitle: 'Episode 1',
        videoDuration: '1:02:03',
        language: 'en',
        maxClips: 10
      })
    ).toBe('Episode 1 · 1:02:03 · en · 10')
    expect(
      composeSystemPrompt('Prompt', 'Contract', {
        videoTitle: 'T',
        videoDuration: '0:01:00',
        language: 'en',
        maxClips: 3
      })
    ).toBe('Prompt\n\nContract')
    expect(formatDurationHms(3_723_000)).toBe('1:02:03')
  })
})

describe('PromptStore', () => {
  it('loads the built-in prompts and fixed contract', async () => {
    const library = await store.list()
    expect(library.prompts.filter((prompt) => prompt.builtin)).toHaveLength(6)
    expect(library.prompts.some((prompt) => prompt.id === 'builtin-captions-v1')).toBe(false)
    expect(library.contract).toContain('Output format (mandatory)')
    expect(await store.readCaptionsPrompt()).toContain('kind: captions')
    expect((await store.get('builtin-medium-v1')).bucket).toBe('medium')
    expect((await store.get('builtin-medium-v2')).version).toBe(2)
    expect(library.prompts.find((prompt) => prompt.bucket === 'medium')?.id).toBe(
      'builtin-medium-v2'
    )
  })

  it('creates, edits, renames and deletes a custom prompt', async () => {
    const created = await store.saveCustom({
      name: 'My short prompt',
      bucket: 'short',
      content: 'Find the best clips for {{maxClips}} clips.'
    })
    expect(created.builtin).toBe(false)
    expect(created.id.startsWith('custom-')).toBe(true)
    expect((await store.get(created.id)).content).toContain('Find the best clips')

    const edited = await store.saveCustom({
      id: created.id,
      name: 'Renamed prompt',
      bucket: 'medium',
      content: 'New body'
    })
    expect(edited.name).toBe('Renamed prompt')
    expect(edited.bucket).toBe('medium')

    const afterDelete = await store.deleteCustom(created.id)
    expect(afterDelete.prompts.find((prompt) => prompt.id === created.id)).toBeUndefined()
    await expect(store.get(created.id)).rejects.toThrow('not found')
  })

  it('imports a custom markdown file and refuses to modify built-ins', async () => {
    const file = join(customDir, 'imported.md')
    await writeFile(
      file,
      '---\nid: ignored\nname: Imported prompt\nbucket: long\nversion: 1\n---\n\nImported body\n'
    )
    const imported = await store.importCustom(file)
    expect(imported.name).toBe('Imported prompt')
    expect(imported.bucket).toBe('long')
    expect(await store.get(imported.id)).toMatchObject({ name: 'Imported prompt' })

    await expect(
      store.saveCustom({ id: 'builtin-short-v1', name: 'Nope', bucket: 'short', content: 'x' })
    ).rejects.toThrow('read-only')
    await expect(store.deleteCustom('builtin-short-v1')).rejects.toThrow('cannot be deleted')
  })
})
