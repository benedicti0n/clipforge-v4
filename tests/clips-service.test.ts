import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Project } from '@shared/schemas/project'
import type { ClipsRun } from '@shared/clips/schema'
import { ClipsService } from '@main/services/clips'
import type { JobManager } from '@main/jobs/job-manager'
import type { OpenRouterClient } from '@main/services/openrouter'
import type { PromptStore } from '@main/services/prompt-store'
import type { WhisperService } from '@main/services/whisper'
import type { ProjectStore } from '@main/stores/project-store'
import type { SecretStore } from '@main/stores/secret-store'
import type { SettingsStore } from '@main/stores/settings-store'

let root: string
let project: Project
let service: ClipsService
let setStepStatus: ReturnType<typeof vi.fn>
let clearClips: ReturnType<typeof vi.fn>
let setClipsRunId: ReturnType<typeof vi.fn>

const clip = {
  startTime: '00:00:00,000',
  endTime: '00:02:30,000',
  totalDuration: '00:02:30,000',
  topic: 'Test topic',
  transcriptionPart: 'Test transcript',
  viralityScore: 8,
  valueScore: 9,
  contentType: 'education',
  viewerValue: 'Test viewer value'
}

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'clipforge-clips-service-'))
  const projectId = 'proj1'
  project = {
    id: projectId,
    name: 'Clips Test',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    source: {
      kind: 'upload',
      path: join(root, 'source.mp4'),
      durationMs: 300_000,
      width: 1280,
      height: 720,
      fps: 30
    },
    transcription: {
      model: 'base',
      language: 'English',
      srtPath: join(root, 'transcript.srt'),
      wordsPath: join(root, 'words.json'),
      origin: 'whisper',
      wordCount: 4,
      metalLine: 'ggml_metal_line'
    },
    transcriptionLanguage: 'auto',
    clipsRunId: 'run1',
    uploadModeUsed: null,
    steps: {
      source: 'done',
      transcription: 'done',
      clips: 'done',
      studio: 'ready',
      captions: 'locked',
      export: 'locked'
    }
  }

  await mkdir(join(root, projectId, 'clips'), { recursive: true })
  await mkdir(join(root, projectId, 'llm', 'runs'), { recursive: true })
  await writeFile(join(root, projectId, 'clips', 'clips.json'), JSON.stringify([clip]))
  await writeFile(
    join(root, projectId, 'clips', 'clips.meta.json'),
    JSON.stringify({
      runId: 'run1',
      items: [
        {
          id: 'clip-1',
          index: 0,
          selected: true,
          warnings: [],
          original: {
            startTime: clip.startTime,
            endTime: clip.endTime,
            transcriptionPart: clip.transcriptionPart
          }
        }
      ]
    })
  )
  const run: ClipsRun = {
    id: 'run1',
    createdAt: new Date().toISOString(),
    model: 'fake/cheap',
    modelName: 'Fake Cheap',
    promptId: 'builtin-short-v1',
    promptName: 'Short',
    promptVersion: 1,
    bucket: 'short',
    origin: 'openrouter',
    costUsd: 0.001,
    durationMs: 500,
    clipCount: 1,
    finishReason: 'stop',
    projectId,
    maxTokens: 16_000,
    reasoningEffort: null,
    provider: null,
    requestChars: 100,
    estimatedInputTokens: 30,
    estimatedCostUsd: 0.002,
    actualPromptTokens: 40,
    completionTokens: 50,
    rawResponse: JSON.stringify([clip]),
    reasoning: '',
    messages: [],
    clips: [clip],
    metaItems: [
      {
        id: 'clip-1',
        index: 0,
        selected: true,
        warnings: [],
        original: {
          startTime: clip.startTime,
          endTime: clip.endTime,
          transcriptionPart: clip.transcriptionPart
        }
      }
    ],
    parseError: null,
    warnings: []
  }
  await writeFile(join(root, projectId, 'llm', 'runs', 'run1.json'), JSON.stringify(run))

  setStepStatus = vi.fn(async () => project)
  clearClips = vi.fn(async () => project)
  setClipsRunId = vi.fn(async () => project)
  const projects = {
    get: async () => project,
    setStepStatus,
    setClipsRunId,
    clearClips
  } as unknown as ProjectStore
  const settings = { get: () => ({ workspaceDir: root }) } as unknown as SettingsStore
  service = new ClipsService({
    userDataDir: root,
    settings,
    projects,
    secrets: {} as SecretStore,
    jobs: { hasPendingJob: () => false } as unknown as JobManager,
    whisper: {
      getOutput: async () => ({
        origin: 'whisper',
        approximate: false,
        wordsCount: 4,
        segments: [{ index: 1, startMs: 0, endMs: 300_000, text: 'Test transcript' }],
        metalLine: null,
        elapsedMs: 1,
        realtimeFactor: 1
      })
    } as unknown as WhisperService,
    prompts: {} as PromptStore,
    openrouter: {} as OpenRouterClient
  })
})

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('ClipsService state and files', () => {
  it('loads clips, meta, current run and run history', async () => {
    const state = await service.getState('proj1')
    expect(state.clips).toHaveLength(1)
    expect(state.clips[0]?.topic).toBe('Test topic')
    expect(state.meta.items[0]?.selected).toBe(true)
    expect(state.runs).toHaveLength(1)
    expect(state.runs[0]).toMatchObject({ modelName: 'Fake Cheap', clipCount: 1 })
    expect(state.run?.id).toBe('run1')
  })

  it('builds a clips.json export', async () => {
    const exported = await service.buildExport('proj1')
    expect(exported.fileName).toBe('clips-test-clips.json')
    expect(JSON.parse(exported.content)).toHaveLength(1)
  })

  it('removes clips files and resets the step', async () => {
    await service.removeClips('proj1')
    expect(clearClips).toHaveBeenCalledWith('proj1')
    await expect(readFile(join(root, 'proj1', 'clips', 'clips.json'))).rejects.toThrow()
    const state = await service.getState('proj1')
    expect(state.clips).toHaveLength(0)
  })

  it('switches a run into the current clips files', async () => {
    const state = await service.selectRun('proj1', 'run1')
    expect(state.clips).toHaveLength(1)
    expect(setClipsRunId).toHaveBeenCalledWith('proj1', 'run1')
    expect(setStepStatus).toHaveBeenCalledWith('proj1', 'clips', 'done')
  })
})
