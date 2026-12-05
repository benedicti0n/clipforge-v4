import { access, mkdir, mkdtemp, readFile, rename, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { ProjectStore } from '@main/stores/project-store'
import { ProjectSchema } from '@shared/schemas/project'

let root: string
let workspaceDir: string
let trashDir: string
let lastProjectId: string | null
let store: ProjectStore

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'clipforge-projects-'))
  workspaceDir = join(root, 'projects')
  trashDir = join(root, 'trash')
  await mkdir(trashDir, { recursive: true })
  lastProjectId = null
  store = new ProjectStore({
    getWorkspaceDir: () => workspaceDir,
    trashItem: async (path) => {
      await rename(path, join(trashDir, path.split('/').pop() ?? 'deleted'))
    },
    getLastProjectId: () => lastProjectId,
    setLastProjectId: async (id) => {
      lastProjectId = id
    }
  })
})

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

const readProject = async (id: string): Promise<Record<string, unknown>> =>
  JSON.parse(await readFile(join(workspaceDir, id, 'project.json'), 'utf8')) as Record<
    string,
    unknown
  >

describe('ProjectStore', () => {
  it('creates a project folder with the initial stepper state', async () => {
    const project = await store.create('  My podcast  ')
    expect(project.name).toBe('My podcast')
    expect(project.steps.source).toBe('ready')
    expect(project.steps.transcription).toBe('locked')
    expect(project.steps.export).toBe('locked')
    expect(lastProjectId).toBe(project.id)
    expect((await readProject(project.id)).name).toBe('My podcast')
  })

  it('unlocks Export for old projects whose Captions are done', () => {
    const parsed = ProjectSchema.parse({
      id: 'old1',
      name: 'Old project',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      source: null,
      transcription: null,
      transcriptionLanguage: 'auto',
      clipsRunId: null,
      uploadModeUsed: null,
      steps: {
        source: 'done',
        transcription: 'done',
        clips: 'done',
        studio: 'done',
        captions: 'done'
      }
    })
    expect(parsed.steps.export).toBe('ready')
  })

  it('lists projects newest first and opens one', async () => {
    const first = await store.create('First')
    await new Promise((resolve) => setTimeout(resolve, 10))
    const second = await store.create('Second')
    const list = await store.list()
    expect(list.map((project) => project.id)).toEqual([second.id, first.id])

    lastProjectId = null
    const opened = await store.open(first.id)
    expect(opened.name).toBe('First')
    expect(lastProjectId).toBe(first.id)
  })

  it('persists renames', async () => {
    const project = await store.create('Old name')
    const renamed = await store.rename(project.id, 'New name')
    expect(renamed.name).toBe('New name')
    expect((await store.open(project.id)).name).toBe('New name')
  })

  it('applies the step-locking rule and persists it', async () => {
    const project = await store.create('Steps')
    const sourceDone = await store.setStepStatus(project.id, 'source', 'done')
    expect(sourceDone.steps.transcription).toBe('ready')

    const transcriptionDone = await store.setStepStatus(project.id, 'transcription', 'done')
    expect(transcriptionDone.steps.clips).toBe('ready')

    const reopened = await store.open(project.id)
    expect(reopened.steps.clips).toBe('ready')

    const reset = await store.setStepStatus(project.id, 'source', 'ready')
    expect(reset.steps.transcription).toBe('locked')
    expect(reset.steps.clips).toBe('locked')
    await expect(store.setStepStatus(project.id, 'clips', 'done')).rejects.toThrow('locked')
  })

  it('moves a deleted project to Trash and clears the last id', async () => {
    const project = await store.create('Delete me')
    lastProjectId = project.id
    await expect(store.delete(project.id)).resolves.toBe(true)
    await expect(access(join(workspaceDir, project.id))).rejects.toThrow()
    await expect(access(join(trashDir, project.id))).resolves.toBeUndefined()
    expect(lastProjectId).toBeNull()
  })

  it('rejects path traversal in project ids', async () => {
    await expect(store.open('../../etc')).rejects.toThrow('Invalid project id')
    await expect(store.directoryFor('../secrets')).rejects.toThrow('Invalid project id')
  })

  it('clears a source and re-locks downstream steps', async () => {
    const project = await store.create('Reset source')
    await store.updateSource(
      project.id,
      {
        kind: 'upload',
        path: '/tmp/reference.mp4',
        title: 'reference',
        durationMs: 2_000,
        width: 320,
        height: 180,
        fps: 30
      },
      'reference'
    )
    await store.setStepStatus(project.id, 'source', 'done')
    expect(await store.getReferencedSourcePaths()).toContain('/tmp/reference.mp4')

    const cleared = await store.clearSource(project.id)
    expect(cleared.source).toBeNull()
    expect(cleared.uploadModeUsed).toBeNull()
    expect(cleared.steps.source).toBe('ready')
    expect(cleared.steps.transcription).toBe('locked')
    expect(await store.getReferencedSourcePaths()).not.toContain('/tmp/reference.mp4')
  })
})
