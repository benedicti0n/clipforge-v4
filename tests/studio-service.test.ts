import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ClipsState } from '@shared/clips/schema'
import type { Project } from '@shared/schemas/project'
import type { Word } from '@shared/schemas/transcription'
import { DEFAULT_FORMAT, type CutInfo, type WatermarkProfile } from '@shared/schemas/studio'
import { StudioService } from '@main/services/studio'
import { JobManager } from '@main/jobs/job-manager'
import type { ClipsService } from '@main/services/clips'
import type { CutterService } from '@main/services/cutter'
import type { ProjectStore } from '@main/stores/project-store'
import type { SettingsStore } from '@main/stores/settings-store'

let root: string
let project: Project
let service: StudioService
let jobs: JobManager
let stepStatus: string
let clipsState: ClipsState
let cutCalls: number
let watermarkProfiles: WatermarkProfile[]
let defaultWatermarkId: string | null

const words: Word[] = [
  { text: 'One', startMs: 1_000, endMs: 1_400, confidence: 1 },
  { text: 'two', startMs: 1_400, endMs: 1_800, confidence: 1 },
  { text: 'three', startMs: 1_800, endMs: 2_200, confidence: 1 },
  { text: 'four', startMs: 20_000, endMs: 20_500, confidence: 1 },
  { text: 'five', startMs: 20_500, endMs: 21_000, confidence: 1 }
]

function makeClip(topic: string, start: string, end: string) {
  return {
    startTime: start,
    endTime: end,
    totalDuration: end,
    topic,
    transcriptionPart: 'One two three',
    viralityScore: 8,
    valueScore: 8,
    contentType: 'education',
    viewerValue: 'Value'
  }
}

async function waitForJob(id: string): Promise<string> {
  for (let attempt = 0; attempt < 300; attempt += 1) {
    const snapshot = jobs.get(id)
    if (snapshot && ['done', 'failed', 'cancelled'].includes(snapshot.status)) {
      return snapshot.status
    }
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
  throw new Error('job did not settle')
}

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'clipforge-studio-service-'))
  const projectId = 'proj1'
  project = {
    id: projectId,
    name: 'Studio Test',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    source: {
      kind: 'upload',
      path: join(root, 'source.mp4'),
      durationMs: 120_000,
      width: 1920,
      height: 1080,
      fps: 30,
      videoCodec: 'h264',
      bitrate: 1_000_000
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
  await mkdir(join(root, projectId, 'transcript'), { recursive: true })
  await writeFile(join(root, projectId, 'transcript', 'words.json'), JSON.stringify(words))
  await mkdir(join(root, projectId, 'clips'), { recursive: true })
  clipsState = {
    clips: [
      makeClip('First clip', '00:00:01,000', '00:00:15,000'),
      makeClip('Second clip', '00:00:30,000', '00:00:55,000')
    ],
    meta: {
      runId: 'run1',
      items: [
        {
          id: 'clip-1',
          index: 0,
          selected: true,
          warnings: [],
          original: {
            startTime: '00:00:01,000',
            endTime: '00:00:15,000',
            transcriptionPart: 'One two three'
          }
        },
        {
          id: 'clip-2',
          index: 1,
          selected: true,
          warnings: [],
          original: {
            startTime: '00:00:30,000',
            endTime: '00:00:55,000',
            transcriptionPart: 'One two three'
          }
        }
      ]
    },
    runId: 'run1',
    run: null,
    runs: []
  }
  stepStatus = 'ready'
  cutCalls = 0
  watermarkProfiles = []
  defaultWatermarkId = null
  jobs = new JobManager()

  const projects = {
    get: async () => project,
    setStepStatus: async (_id: string, step: string, status: string) => {
      if (step === 'studio') stepStatus = status
      project = {
        ...project,
        steps: { ...project.steps, studio: status as Project['steps']['studio'] }
      }
      return project
    }
  }
  const settings = {
    get: () => ({
      workspaceDir: root,
      outputDir: join(root, 'output'),
      cutPaddingSec: 2,
      defaultCaptionPresetId: 'default',
      defaultWatermarkProfileId: defaultWatermarkId,
      renderConcurrency: 6,
      exportQuality: 'standard'
    }),
    update: vi.fn(async () => undefined)
  }
  const clips = {
    getState: async () => clipsState
  } as unknown as ClipsService
  const cutter = {
    cutClip: async (input: { clipId: string; clipIndex: number }): Promise<CutInfo> => {
      cutCalls += 1
      return {
        clipId: input.clipId,
        path: join(root, 'proj1', 'clips', 'raw', `0${input.clipIndex + 1}.mp4`),
        thumbnailPath: null,
        cutStartMs: 0,
        cutEndMs: 21_000,
        paddingSec: 2,
        codec: 'h264',
        sizeBytes: 12_345,
        mode: 'copy',
        hash: '',
        createdAt: new Date().toISOString()
      }
    }
  } as unknown as CutterService
  service = new StudioService({
    userDataDir: root,
    settings: settings as unknown as SettingsStore,
    projects: projects as unknown as ProjectStore,
    clips,
    cutter,
    jobs,
    presetsDir: join(root, 'caption-presets'),
    watermarks: { listProfiles: async () => watermarkProfiles } as never,
    mediaUrl: (path: string) => `media://${path}`
  })
})

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('StudioService', () => {
  it('builds studio state with built-in presets and default edits', async () => {
    const state = await service.getState('proj1')
    expect(state.presets).toHaveLength(7)
    expect(state.defaultPresetId).toBe('default')
    expect(state.watermarkProfiles).toEqual([])
    expect(state.exports).toEqual([])
    expect(state.clips[0]?.exportRecord).toBeNull()
    expect(state.clips).toHaveLength(2)
    expect(state.clips[0]).toMatchObject({
      id: 'clip-1',
      cutState: 'missing',
      selected: true
    })
    expect(state.clips[0]?.words.map((word) => word.index)).toEqual([0, 1, 2])
    expect(state.edits['clip-1']).toMatchObject({
      clipId: 'clip-1',
      presetId: 'default',
      styleOverrides: {},
      textOverrides: {},
      trim: null,
      format: DEFAULT_FORMAT,
      watermark: null,
      watermarkEnabled: true
    })
  })

  it('clamps trim to the cut and persists text overrides', async () => {
    await service.getState('proj1')
    const edits = await service.saveEdits('proj1', 'clip-1', {
      presetId: 'clean-subtitle',
      textOverrides: { '0': 'One!', '1': 'two' },
      trim: { startMs: 0, endMs: 90_000 }
    })
    expect(edits.presetId).toBe('clean-subtitle')
    expect(edits.textOverrides['0']).toBe('One!')
    expect(edits.trim).toEqual({ startMs: 1_000, endMs: 15_000 })
    const file = JSON.parse(
      await readFile(join(root, 'proj1', 'clips', 'edits', 'clip-1.json'), 'utf8')
    )
    expect(file.trim).toEqual({ startMs: 1_000, endMs: 15_000 })
  })

  it('falls back to the default preset when an edits file references a deleted preset', async () => {
    await service.getState('proj1')
    const edits = await service.saveEdits('proj1', 'clip-1', {
      presetId: 'custom-missing'
    })
    expect(edits.presetId).toBe('default')
  })

  it('saves, renames, deletes and defaults custom presets', async () => {
    const state = await service.getState('proj1')
    const saved = await service.savePreset({
      name: 'My style',
      style: state.presets[0]!.style
    })
    expect(saved.id.startsWith('custom-')).toBe(true)
    expect(saved.builtin).toBe(false)
    const renamed = await service.savePreset({
      id: saved.id,
      name: 'Renamed style',
      style: saved.style
    })
    expect(renamed.name).toBe('Renamed style')
    await service.setDefaultPreset(saved.id)
    expect((await service.listPresets()).some((preset) => preset.id === saved.id)).toBe(true)
    const remaining = await service.deletePreset(saved.id)
    expect(remaining.some((preset) => preset.id === saved.id)).toBe(false)
    await expect(
      service.savePreset({ id: 'bold-pop', name: 'Nope', style: saved.style })
    ).rejects.toThrow('read-only')
  })

  it('cuts selected clips, records them and marks studio done', async () => {
    watermarkProfiles = [
      {
        id: 'wm-1',
        name: 'Logo',
        config: {
          type: 'text',
          imagePath: null,
          text: 'CF',
          fontFamily: 'Montserrat',
          fontWeight: 800,
          color: '#ffffff',
          strokeColor: '#000000',
          strokeEnabled: false,
          strokeWidth: 0,
          shadow: null,
          position: 'top-right',
          marginPercent: 4,
          sizePercent: 4,
          opacity: 0.8
        }
      }
    ]
    defaultWatermarkId = 'wm-1'
    const result = await service.ensureCuts('proj1')
    expect(result.jobId).toBeTruthy()
    await expect(waitForJob(result.jobId!)).resolves.toBe('done')
    expect(cutCalls).toBe(2)
    expect(stepStatus).toBe('done')
    const state = await service.getState('proj1')
    expect(state.clips.every((clip) => clip.cutState === 'ready')).toBe(true)
    expect(state.clips[0]?.cut?.hash).toMatch(/^[0-9a-f]{8}$/)
    const built = await service.buildComposition('proj1', 'clip-1')
    expect(built.watermarkName).toBe('Logo')
    expect(built.props.watermark?.type).toBe('text')
    expect(built.props.videoSrc).toContain('source.mp4')
    expect(built.props.cutStartMs).toBe(0)
    const cuts = JSON.parse(await readFile(join(root, 'proj1', 'clips', 'cuts.json'), 'utf8')) as {
      clips: Record<string, unknown>
    }
    expect(Object.keys(cuts.clips)).toEqual(['clip-1', 'clip-2'])
  })
})
