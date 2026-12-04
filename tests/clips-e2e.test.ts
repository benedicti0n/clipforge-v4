import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Project } from '@shared/schemas/project'
import type { Word } from '@shared/schemas/transcription'
import { CONTRACT_KEYS } from '@shared/clips/validate'
import { ClipsService } from '@main/services/clips'
import { JobManager } from '@main/jobs/job-manager'
import { OpenRouterClient } from '@main/services/openrouter'
import { PromptStore } from '@main/services/prompt-store'
import { startFakeOpenRouter, type FakeOpenRouter } from './helpers/fake-openrouter'

let root: string
let fake: FakeOpenRouter
let jobs: JobManager
let service: ClipsService
let project: Project
let stepStatus: string

const words: Word[] = [
  { text: 'This', startMs: 2_200, endMs: 2_500, confidence: 1 },
  { text: 'video', startMs: 2_500, endMs: 2_900, confidence: 1 },
  { text: 'introduces', startMs: 2_900, endMs: 3_400, confidence: 1 },
  { text: 'creative', startMs: 3_400, endMs: 3_900, confidence: 1 },
  { text: 'commons', startMs: 3_900, endMs: 4_400, confidence: 1 },
  { text: 'licenses.', startMs: 4_400, endMs: 4_900, confidence: 1 },
  { text: 'Last', startMs: 109_200, endMs: 109_500, confidence: 1 },
  { text: 'word', startMs: 109_500, endMs: 109_900, confidence: 1 }
]

async function waitForJob(id: string): Promise<string> {
  for (let attempt = 0; attempt < 400; attempt += 1) {
    const snapshot = jobs.get(id)
    if (snapshot && ['done', 'failed', 'cancelled'].includes(snapshot.status)) {
      return snapshot.status
    }
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
  throw new Error(`Job ${id} did not settle`)
}

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'clipforge-clips-e2e-'))
  fake = await startFakeOpenRouter()
  const projectId = 'proj1'
  project = {
    id: projectId,
    name: 'Clips E2E',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    source: {
      kind: 'upload',
      path: join(root, 'source.mp4'),
      title: 'Test source',
      durationMs: 300_000,
      width: 1280,
      height: 720,
      fps: 30
    },
    transcription: {
      model: 'tiny',
      language: 'English',
      srtPath: join(root, projectId, 'transcript', 'transcript.srt'),
      wordsPath: join(root, projectId, 'transcript', 'words.json'),
      origin: 'whisper',
      wordCount: words.length
    },
    transcriptionLanguage: 'auto',
    clipsRunId: null,
    uploadModeUsed: null,
    steps: {
      source: 'done',
      transcription: 'done',
      clips: 'ready',
      studio: 'locked',
      captions: 'locked'
    }
  }
  await mkdir(join(root, projectId, 'transcript'), { recursive: true })
  await writeFile(join(root, projectId, 'transcript', 'words.json'), JSON.stringify(words))
  stepStatus = 'ready'

  const projects = {
    get: async () => project,
    setStepStatus: async (_id: string, _step: string, status: string) => {
      stepStatus = status
      project = {
        ...project,
        steps: { ...project.steps, clips: status as Project['steps']['clips'] }
      }
      return project
    },
    setClipsRunId: async (_id: string, runId: string | null) => {
      project = { ...project, clipsRunId: runId }
      return project
    },
    clearClips: async () => project
  }

  jobs = new JobManager()
  const settings = {
    get: () => ({
      workspaceDir: root,
      openrouterModel: null,
      favoriteOpenRouterModels: []
    }),
    update: async () => undefined
  }
  const secrets = {
    getActive: async () => ({ name: 'env', value: 'sk-or-fake' })
  }
  const whisper = {
    getOutput: async () => ({
      origin: 'whisper',
      approximate: false,
      wordsCount: words.length,
      segments: [
        {
          index: 1,
          startMs: 2_200,
          endMs: 4_900,
          text: 'This video introduces creative commons licenses.'
        },
        { index: 2, startMs: 109_200, endMs: 109_900, text: 'Last word' }
      ],
      metalLine: null,
      elapsedMs: 1,
      realtimeFactor: 1
    })
  }
  const prompts = new PromptStore({
    builtinDir: join(process.cwd(), 'resources', 'prompts'),
    customDir: join(root, 'prompts')
  })
  const openrouter = new OpenRouterClient({
    cacheFile: join(root, 'models.json'),
    baseUrl: fake.url
  })
  service = new ClipsService({
    userDataDir: root,
    settings: settings as never,
    projects: projects as never,
    secrets: secrets as never,
    jobs,
    whisper: whisper as never,
    prompts,
    openrouter
  })
})

afterEach(async () => {
  await fake.close()
  await rm(root, { recursive: true, force: true })
})

describe('ClipsService against the fake OpenRouter server', () => {
  it('streams a run, snaps to words and writes the nine-key contract', async () => {
    const { jobId, runId } = await service.start({
      projectId: 'proj1',
      model: 'fake/cheap',
      promptId: 'builtin-short-v1',
      bucket: 'short',
      maxClips: 3
    })
    await expect(waitForJob(jobId)).resolves.toBe('done')

    const clips = JSON.parse(
      await readFile(join(root, 'proj1', 'clips', 'clips.json'), 'utf8')
    ) as Array<Record<string, unknown>>
    expect(clips).toHaveLength(1)
    expect(Object.keys(clips[0]!)).toEqual([...CONTRACT_KEYS])
    expect(clips[0]).toMatchObject({
      startTime: '00:00:02,200',
      endTime: '00:01:49,900',
      totalDuration: '00:01:47,700',
      transcriptionPart: 'This video introduces creative commons licenses. Last word'
    })
    expect(stepStatus).toBe('done')
    expect(project.clipsRunId).toBe(runId)

    const run = JSON.parse(
      await readFile(join(root, 'proj1', 'llm', 'runs', `${runId}.json`), 'utf8')
    )
    expect(run).toMatchObject({
      model: 'fake/cheap',
      clipCount: 1,
      finishReason: 'stop',
      origin: 'openrouter'
    })
    expect(run.metaItems[0].original.transcriptionPart).toBe(
      'This video will introduce you to creative commons licenses'
    )
  })

  it('saves a failed parse and recovers it through fix-up', async () => {
    const failed = await service.start({
      projectId: 'proj1',
      model: 'fake/bad-json',
      promptId: 'builtin-short-v1',
      bucket: 'short',
      maxClips: 3
    })
    await expect(waitForJob(failed.jobId)).resolves.toBe('failed')
    const failedRun = JSON.parse(
      await readFile(join(root, 'proj1', 'llm', 'runs', `${failed.runId}.json`), 'utf8')
    )
    expect(failedRun.parseError).toContain('JSON array')

    const fixed = await service.fixupRun('proj1', failed.runId)
    await expect(waitForJob(fixed.jobId)).resolves.toBe('done')
    const clips = JSON.parse(
      await readFile(join(root, 'proj1', 'clips', 'clips.json'), 'utf8')
    ) as unknown[]
    expect(clips).toHaveLength(1)
    expect(project.clipsRunId).toBe(fixed.runId)
  })
})
