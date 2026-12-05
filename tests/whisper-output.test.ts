import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Project } from '@shared/schemas/project'
import { serializeSrt } from '@shared/srt'
import type { JobManager } from '@main/jobs/job-manager'
import type { ProjectStore } from '@main/stores/project-store'
import type { SettingsStore } from '@main/stores/settings-store'
import { WhisperService } from '@main/services/whisper'

let directory: string
let service: WhisperService
let project: Project

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'clipforge-whisper-output-'))
  const srtPath = join(directory, 'transcript.srt')
  const txtPath = join(directory, 'transcript.txt')
  const wordsPath = join(directory, 'words.json')
  await writeFile(
    srtPath,
    serializeSrt([
      { index: 1, startMs: 0, endMs: 1_500, text: 'Hello world.' },
      { index: 2, startMs: 2_000, endMs: 3_500, text: 'Second line.' }
    ])
  )
  await writeFile(txtPath, '[00:00–00:01] Hello world.\n[00:02–00:03] Second line.\n')
  await writeFile(wordsPath, '[]')

  project = {
    id: 'test-project',
    name: 'Phase 2 test',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    source: null,
    transcription: {
      model: 'base',
      language: 'English',
      srtPath,
      wordsPath,
      origin: 'whisper',
      wordCount: 4,
      elapsedMs: 1_000,
      realtimeFactor: 5,
      metalLine: 'ggml_metal_library_init: using embedded metal library'
    },
    transcriptionLanguage: 'auto',
    clipsRunId: null,
    uploadModeUsed: null,
    steps: {
      source: 'done',
      transcription: 'done',
      clips: 'ready',
      studio: 'locked',
      captions: 'locked',
      export: 'locked'
    }
  }

  const projects = {
    get: async () => project
  } as unknown as ProjectStore
  const settings = {
    get: () => ({ workspaceDir: directory })
  } as unknown as SettingsStore
  const jobs = {
    hasPendingJob: () => false
  } as unknown as JobManager

  service = new WhisperService({
    userDataDir: directory,
    appPath: process.cwd(),
    settings,
    projects,
    jobs
  })
})

afterEach(async () => {
  await rm(directory, { recursive: true, force: true })
})

describe('transcript output and export', () => {
  it('reads SRT segments for the UI', async () => {
    const output = await service.getOutput('test-project')
    expect(output.segments).toHaveLength(2)
    expect(output.segments[1]).toMatchObject({ startMs: 2_000, endMs: 3_500, text: 'Second line.' })
    expect(output.metalLine).toBe('ggml_metal_library_init: using embedded metal library')
    expect(output.realtimeFactor).toBe(5)
  })

  it('builds SRT and TXT export content with a safe filename', async () => {
    const srt = await service.buildExport('test-project', 'srt')
    const txt = await service.buildExport('test-project', 'txt')
    expect(srt.fileName).toBe('phase-2-test-transcript.srt')
    expect(srt.content).toContain('00:00:00,000 --> 00:00:01,500')
    expect(txt.content).toContain('[00:00–00:01] Hello world.')
  })

  it('returns an empty output when there is no transcript', async () => {
    project = { ...project, transcription: null }
    const output = await service.getOutput('test-project')
    expect(output).toEqual({
      origin: null,
      approximate: false,
      wordsCount: 0,
      segments: [],
      metalLine: null,
      elapsedMs: null,
      realtimeFactor: null
    })
  })
})
