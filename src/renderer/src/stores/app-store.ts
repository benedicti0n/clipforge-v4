import { create } from 'zustand'
import { toast } from 'sonner'
import type {
  AppInfo,
  DoctorReport,
  JobEvent,
  Project,
  Settings,
  SettingsPatch,
  StepId,
  StepStatus,
  Theme,
  TranscriptionOutput,
  WhisperLanguage,
  WhisperModel,
  WhisperState,
  YtdlpStatus,
  ClipsEstimate,
  ClipsState,
  ClipsStreamEvent,
  KeyTestResult,
  OpenRouterModels,
  PromptBucket,
  PromptFile,
  PromptLibrary,
  SecretSummary,
  CaptionPreset,
  ClipEditsPatch,
  StudioState,
  WatermarkConfig,
  WatermarkProfile,
  CaptionsState,
  CaptionsPlatforms,
  CaptionPlatform
} from '@shared/ipc-contract'
import { furthestUnlockedStep, nextStepId } from '@shared/project-steps'
import { handleClipsRunEnd, mergeClipsRunList } from '@shared/clips/run-refresh'
import { call } from '@renderer/lib/api'
import { errorMessage } from '@renderer/lib/format'
import { applyTheme } from '@renderer/lib/theme'

export interface LogLine {
  line: string
  at: string
}

export interface ExportQueueItem {
  jobId: string
  clipId: string
  status: 'queued' | 'running' | 'done' | 'failed' | 'cancelled'
  progress: number
  stage: 'Queued' | 'Preparing' | 'Bundling' | 'Rendering' | 'Encoding' | 'Done' | 'Failed'
  renderedFrames: number
  encodedFrames: number
  etaMs: number | null
  startedAt: string
  error: string | null
}

export interface CurrentJob {
  id: string
  type: string
  projectId: string | null
  status: 'queued' | 'running' | 'done' | 'failed' | 'cancelled'
  progress: number
  logs: LogLine[]
  error: string | null
}

interface AppStore {
  booting: boolean
  booted: boolean
  bootError: string | null
  appInfo: AppInfo | null
  settings: Settings | null
  projects: Project[]
  project: Project | null
  activeStep: StepId
  currentJob: CurrentJob | null
  logsOpen: boolean
  doctorReport: DoctorReport | null
  doctorLoading: boolean
  ytdlpStatus: YtdlpStatus | null
  whisperState: WhisperState | null
  transcriptionOutput: TranscriptionOutput | null
  secrets: SecretSummary[]
  envKeyAvailable: boolean
  keyTest: KeyTestResult | null
  keyTesting: boolean
  openrouterModels: OpenRouterModels | null
  modelsLoading: boolean
  promptLibrary: PromptLibrary | null
  clipsState: ClipsState | null
  clipsEstimate: ClipsEstimate | null
  currentClipsRunId: string | null
  clipsRaw: string
  clipsReasoning: string
  clipsFinishReason: string | null
  clipsStreaming: boolean
  studioState: StudioState | null
  studioLoading: boolean
  exportQueue: ExportQueueItem[]
  captionsState: CaptionsState | null
  captionsLoading: boolean

  boot: () => Promise<void>
  refreshProjects: () => Promise<Project[]>
  refreshProject: (id?: string) => Promise<Project | null>
  refreshYtdlpStatus: () => Promise<YtdlpStatus | null>
  refreshWhisperState: () => Promise<WhisperState | null>
  refreshTranscriptionOutput: (projectId?: string) => Promise<TranscriptionOutput | null>
  refreshSecrets: () => Promise<SecretSummary[]>
  refreshEnvKeyStatus: () => Promise<boolean>
  addSecret: (name: string, value: string) => Promise<boolean>
  removeSecret: (name: string) => Promise<boolean>
  setActiveSecret: (name: string) => Promise<boolean>
  testActiveKey: () => Promise<boolean>
  importEnvKey: () => Promise<boolean>
  refreshOpenRouterModels: (force?: boolean) => Promise<OpenRouterModels | null>
  toggleFavoriteModel: (modelId: string) => Promise<void>
  refreshPromptLibrary: () => Promise<PromptLibrary | null>
  saveCustomPrompt: (input: {
    id?: string | null
    name: string
    bucket: PromptBucket
    content: string
  }) => Promise<PromptFile | null>
  deleteCustomPrompt: (id: string) => Promise<boolean>
  importPrompt: (path: string) => Promise<PromptFile | null>
  refreshClipsState: (projectId?: string) => Promise<ClipsState | null>
  refreshClipsRuns: (projectId?: string) => Promise<void>
  estimateClips: (input: {
    projectId: string
    model: string
    promptId: string
    bucket: PromptBucket
  }) => Promise<ClipsEstimate | null>
  startClipsRun: (input: {
    projectId: string
    model: string
    promptId: string
    bucket: PromptBucket
    allowOverBudget?: boolean
  }) => Promise<boolean>
  continueClipsRun: (runId: string) => Promise<boolean>
  fixupClipsRun: (runId: string) => Promise<boolean>
  selectClipsRun: (runId: string) => Promise<boolean>
  refreshStudioState: (projectId?: string) => Promise<StudioState | null>
  ensureStudioCuts: () => Promise<boolean>
  recutClip: (clipId: string, paddingSec?: number) => Promise<boolean>
  saveClipEdits: (clipId: string, patch: ClipEditsPatch) => Promise<boolean>
  saveCaptionPreset: (input: {
    id?: string | null
    name: string
    style: CaptionPreset['style']
  }) => Promise<CaptionPreset | null>
  deleteCaptionPreset: (id: string) => Promise<boolean>
  setDefaultCaptionPreset: (id: string) => Promise<boolean>
  saveWatermark: (input: {
    id?: string | null
    name: string
    config: WatermarkConfig
  }) => Promise<WatermarkProfile | null>
  deleteWatermark: (id: string) => Promise<boolean>
  setDefaultWatermark: (id: string | null) => Promise<boolean>
  importWatermark: (path: string) => Promise<string | null>
  exportClip: (clipId: string) => Promise<boolean>
  exportAll: (all?: boolean) => Promise<boolean>
  cancelExport: (jobId: string) => Promise<void>
  openExport: (clipId: string, reveal?: boolean) => Promise<void>
  openOutputFolder: () => Promise<void>
  refreshCaptionsState: (projectId?: string) => Promise<CaptionsState | null>
  generateCaptions: (
    clipId: string,
    platform?: CaptionPlatform,
    allowOverBudget?: boolean
  ) => Promise<boolean>
  generateCaptionsBatch: (clipIds: string[], allowOverBudget?: boolean) => Promise<boolean>
  saveCaptions: (clipId: string, current: CaptionsPlatforms) => Promise<boolean>
  restoreCaptionsHistory: (clipId: string, index: number) => Promise<boolean>
  updateClip: (
    index: number,
    patch: {
      startTime: string
      endTime: string
      topic: string
      contentType: string
      viewerValue: string
      viralityScore: number
      valueScore: number
    }
  ) => Promise<boolean>
  setClipSelection: (indices: number[]) => Promise<boolean>
  uploadClipsJson: (path: string, bucket: PromptBucket) => Promise<boolean>
  removeClips: () => Promise<boolean>
  exportClips: () => Promise<void>
  handleClipsEvent: (event: ClipsStreamEvent) => void
  createProject: (name: string) => Promise<boolean>
  openProject: (id: string) => Promise<boolean>
  renameProject: (name: string) => Promise<boolean>
  deleteProject: () => Promise<boolean>
  setActiveStep: (step: StepId) => void
  setStepStatus: (step: StepId, status: StepStatus) => Promise<boolean>
  startSourceUpload: (path: string) => Promise<boolean>
  startSourceYoutube: (url: string) => Promise<boolean>
  removeSource: () => Promise<boolean>
  installYtdlp: () => Promise<boolean>
  updateYtdlp: () => Promise<string | null>
  installWhisper: () => Promise<boolean>
  downloadWhisperModel: (model: WhisperModel) => Promise<boolean>
  deleteWhisperModel: (model: WhisperModel) => Promise<boolean>
  selectWhisperModel: (model: WhisperModel) => Promise<boolean>
  setTranscriptionLanguage: (language: WhisperLanguage) => Promise<boolean>
  startTranscription: (model: WhisperModel, disableGpu?: boolean) => Promise<boolean>
  uploadSrt: (path: string) => Promise<string[] | null>
  removeTranscript: () => Promise<boolean>
  exportTranscript: (format: 'txt' | 'srt') => Promise<void>
  openModelsFolder: () => Promise<void>
  updateSettings: (patch: SettingsPatch) => Promise<boolean>
  toggleTheme: () => Promise<void>
  openProjectFolder: () => Promise<void>
  runDoctor: () => Promise<void>
  startDemoJob: () => Promise<boolean>
  cancelJob: () => Promise<void>
  setLogsOpen: (open: boolean) => void
  handleJobEvent: (event: JobEvent) => void
}

const MAX_CLIENT_LOG_LINES = 2000

function newJob(jobId: string, type: string, projectId: string | null = null): CurrentJob {
  return {
    id: jobId,
    type,
    projectId,
    status: 'running',
    progress: 0,
    logs: [],
    error: null
  }
}

function mergeProject(projects: Project[], project: Project | null): Project | null {
  if (!project) return null
  return projects.find((candidate) => candidate.id === project.id) ?? project
}

export const useAppStore = create<AppStore>()((set, get) => ({
  booting: false,
  booted: false,
  bootError: null,
  appInfo: null,
  settings: null,
  projects: [],
  project: null,
  activeStep: 'source',
  currentJob: null,
  logsOpen: false,
  doctorReport: null,
  doctorLoading: false,
  ytdlpStatus: null,
  whisperState: null,
  transcriptionOutput: null,
  secrets: [],
  envKeyAvailable: false,
  keyTest: null,
  keyTesting: false,
  openrouterModels: null,
  modelsLoading: false,
  promptLibrary: null,
  clipsState: null,
  clipsEstimate: null,
  currentClipsRunId: null,
  clipsRaw: '',
  clipsReasoning: '',
  clipsFinishReason: null,
  clipsStreaming: false,
  studioState: null,
  studioLoading: false,
  exportQueue: [],
  captionsState: null,
  captionsLoading: false,

  boot: async () => {
    if (get().booting || get().booted) return
    set({ booting: true, bootError: null })
    try {
      const [appInfo, settings, projects] = await Promise.all([
        call(window.api.app.info()),
        call(window.api.settings.get()),
        call(window.api.projects.list())
      ])
      applyTheme(settings.theme)

      let project: Project | null = null
      let activeStep: StepId = 'source'
      if (settings.lastProjectId) {
        try {
          project = await call(window.api.projects.open(settings.lastProjectId))
          activeStep = furthestUnlockedStep(project.steps)
        } catch {
          // The last project may have been moved or trashed outside the app.
        }
      }

      set({
        booting: false,
        booted: true,
        appInfo,
        settings,
        projects,
        project,
        activeStep,
        transcriptionOutput: null,
        clipsState: null,
        studioState: null,
        exportQueue: [],
        currentClipsRunId: null,
        clipsRaw: '',
        clipsReasoning: '',
        clipsFinishReason: null,
        clipsStreaming: false
      })
    } catch (error) {
      set({ booting: false, bootError: errorMessage(error) })
    }
  },

  refreshProjects: async () => {
    const projects = await call(window.api.projects.list())
    set({ projects, project: mergeProject(projects, get().project) })
    return projects
  },

  refreshProject: async (id) => {
    const current = get().project
    const projectId = id ?? current?.id
    if (!projectId) return null
    try {
      const project = await call(window.api.projects.get(projectId))
      const projects = await call(window.api.projects.list())
      if (get().project?.id === projectId) {
        set({ project, projects })
      } else {
        set({ projects })
      }
      return project
    } catch {
      return null
    }
  },

  refreshYtdlpStatus: async () => {
    try {
      const ytdlpStatus = await call(window.api.source.ytdlpStatus())
      set({ ytdlpStatus })
      return ytdlpStatus
    } catch {
      return null
    }
  },

  refreshWhisperState: async () => {
    try {
      const whisperState = await call(window.api.transcription.state())
      set({ whisperState })
      return whisperState
    } catch {
      return null
    }
  },

  refreshTranscriptionOutput: async (projectId) => {
    const id = projectId ?? get().project?.id
    if (!id) {
      set({ transcriptionOutput: null })
      return null
    }
    try {
      const transcriptionOutput = await call(window.api.transcription.output(id))
      set({ transcriptionOutput })
      return transcriptionOutput
    } catch {
      return null
    }
  },

  refreshSecrets: async () => {
    try {
      const secrets = await call(window.api.secrets.list())
      set({ secrets })
      return secrets
    } catch {
      return []
    }
  },

  refreshEnvKeyStatus: async () => {
    try {
      const { available } = await call(window.api.openrouter.envStatus())
      set({ envKeyAvailable: available })
      return available
    } catch {
      return false
    }
  },

  addSecret: async (name, value) => {
    try {
      const secrets = await call(window.api.secrets.add(name, value))
      set({ secrets, keyTest: null })
      toast.success('API key saved')
      return true
    } catch (error) {
      toast.error(errorMessage(error))
      return false
    }
  },

  removeSecret: async (name) => {
    try {
      const secrets = await call(window.api.secrets.remove(name))
      set({ secrets, keyTest: null })
      return true
    } catch (error) {
      toast.error(errorMessage(error))
      return false
    }
  },

  setActiveSecret: async (name) => {
    try {
      const secrets = await call(window.api.secrets.setActive(name))
      set({ secrets, keyTest: null })
      return true
    } catch (error) {
      toast.error(errorMessage(error))
      return false
    }
  },

  testActiveKey: async () => {
    set({ keyTesting: true })
    try {
      const keyTest = await call(window.api.openrouter.testKey())
      set({ keyTest })
      toast.success(`Key works${keyTest.label ? ` — ${keyTest.label}` : ''}`)
      return true
    } catch (error) {
      set({ keyTest: null })
      toast.error(errorMessage(error))
      return false
    } finally {
      set({ keyTesting: false })
    }
  },

  importEnvKey: async () => {
    try {
      const secrets = await call(window.api.openrouter.importEnv())
      set({ secrets, envKeyAvailable: false })
      toast.success('Imported OPENROUTER_API_KEY as “env”')
      return true
    } catch (error) {
      toast.error(errorMessage(error))
      return false
    }
  },

  refreshOpenRouterModels: async (force = false) => {
    set({ modelsLoading: true })
    try {
      const openrouterModels = await call(window.api.openrouter.models(force))
      set({ openrouterModels })
      return openrouterModels
    } catch (error) {
      toast.error(errorMessage(error))
      return null
    } finally {
      set({ modelsLoading: false })
    }
  },

  toggleFavoriteModel: async (modelId) => {
    const settings = get().settings
    if (!settings) return
    const favorites = settings.favoriteOpenRouterModels.includes(modelId)
      ? settings.favoriteOpenRouterModels.filter((id) => id !== modelId)
      : [...settings.favoriteOpenRouterModels, modelId]
    try {
      const updated = await call(
        window.api.settings.update({ favoriteOpenRouterModels: favorites })
      )
      set({ settings: updated })
    } catch (error) {
      toast.error(errorMessage(error))
    }
  },

  refreshPromptLibrary: async () => {
    try {
      const promptLibrary = await call(window.api.prompts.list())
      set({ promptLibrary })
      return promptLibrary
    } catch (error) {
      toast.error(errorMessage(error))
      return null
    }
  },

  saveCustomPrompt: async (input) => {
    try {
      const prompt = await call(window.api.prompts.save(input))
      await get().refreshPromptLibrary()
      toast.success('Prompt saved')
      return prompt
    } catch (error) {
      toast.error(errorMessage(error))
      return null
    }
  },

  deleteCustomPrompt: async (id) => {
    try {
      const promptLibrary = await call(window.api.prompts.delete(id))
      set({ promptLibrary })
      toast.success('Prompt deleted')
      return true
    } catch (error) {
      toast.error(errorMessage(error))
      return false
    }
  },

  importPrompt: async (path) => {
    try {
      const prompt = await call(window.api.prompts.import(path))
      await get().refreshPromptLibrary()
      toast.success(`Imported “${prompt.name}”`)
      return prompt
    } catch (error) {
      toast.error(errorMessage(error))
      return null
    }
  },

  refreshClipsState: async (projectId) => {
    const id = projectId ?? get().project?.id
    if (!id) return null
    try {
      const clipsState = await call(window.api.clips.state(id))
      const current = get()
      if (clipsState.run) {
        set({
          clipsState,
          currentClipsRunId: clipsState.run.id,
          clipsRaw: clipsState.run.rawResponse,
          clipsReasoning: clipsState.run.reasoning,
          clipsFinishReason: clipsState.run.finishReason
        })
      } else {
        set({
          clipsState,
          currentClipsRunId: current.currentClipsRunId,
          clipsRaw: current.clipsRaw,
          clipsReasoning: current.clipsReasoning
        })
      }
      return clipsState
    } catch {
      return null
    }
  },

  refreshClipsRuns: async (projectId) => {
    const id = projectId ?? get().project?.id
    if (!id) return
    try {
      const state = await call(window.api.clips.state(id))
      const merged = mergeClipsRunList(get().clipsState, state.runs)
      if (merged) set({ clipsState: merged })
    } catch {
      // The next full state refresh will pick up the run list.
    }
  },

  estimateClips: async (input) => {
    try {
      const clipsEstimate = await call(window.api.clips.estimate(input))
      set({ clipsEstimate })
      return clipsEstimate
    } catch {
      return null
    }
  },

  startClipsRun: async (input) => {
    set({
      currentClipsRunId: null,
      clipsRaw: '',
      clipsReasoning: '',
      clipsFinishReason: null,
      clipsStreaming: true
    })
    try {
      const { jobId, runId } = await call(window.api.clips.start(input))
      const existing = get().currentJob
      set({
        currentClipsRunId: get().currentClipsRunId ?? runId,
        currentJob: existing?.id === jobId ? existing : newJob(jobId, 'clips.llm', input.projectId)
      })
      return true
    } catch (error) {
      set({ clipsStreaming: false })
      toast.error(errorMessage(error))
      return false
    }
  },

  continueClipsRun: async (runId) => {
    const project = get().project
    if (!project) return false
    set({
      currentClipsRunId: null,
      clipsRaw: '',
      clipsReasoning: '',
      clipsFinishReason: null,
      clipsStreaming: true
    })
    try {
      const result = await call(window.api.clips.continueRun(project.id, runId))
      const existing = get().currentJob
      set({
        currentClipsRunId: get().currentClipsRunId ?? result.runId,
        currentJob:
          existing?.id === result.jobId ? existing : newJob(result.jobId, 'clips.llm', project.id)
      })
      return true
    } catch (error) {
      set({ clipsStreaming: false })
      toast.error(errorMessage(error))
      return false
    }
  },

  fixupClipsRun: async (runId) => {
    const project = get().project
    if (!project) return false
    set({
      currentClipsRunId: null,
      clipsRaw: '',
      clipsReasoning: '',
      clipsFinishReason: null,
      clipsStreaming: true
    })
    try {
      const result = await call(window.api.clips.fixup(project.id, runId))
      const existing = get().currentJob
      set({
        currentClipsRunId: get().currentClipsRunId ?? result.runId,
        currentJob:
          existing?.id === result.jobId ? existing : newJob(result.jobId, 'clips.llm', project.id)
      })
      return true
    } catch (error) {
      set({ clipsStreaming: false })
      toast.error(errorMessage(error))
      return false
    }
  },

  selectClipsRun: async (runId) => {
    const project = get().project
    if (!project) return false
    try {
      const clipsState = await call(window.api.clips.selectRun(project.id, runId))
      set({
        clipsState,
        currentClipsRunId: runId,
        clipsRaw: clipsState.run?.rawResponse ?? '',
        clipsReasoning: clipsState.run?.reasoning ?? '',
        clipsFinishReason: clipsState.run?.finishReason ?? null
      })
      await get().refreshProject(project.id)
      return true
    } catch (error) {
      toast.error(errorMessage(error))
      return false
    }
  },

  refreshStudioState: async (projectId) => {
    const id = projectId ?? get().project?.id
    if (!id) return null
    set({ studioLoading: true })
    try {
      const studioState = await call(window.api.studio.state(id))
      set({ studioState, studioLoading: false })
      return studioState
    } catch (error) {
      set({ studioLoading: false })
      toast.error(errorMessage(error))
      return null
    }
  },

  ensureStudioCuts: async () => {
    const project = get().project
    if (!project) return false
    try {
      const result = await call(window.api.studio.ensureCuts(project.id))
      if (!result.jobId) {
        await get().refreshStudioState(project.id)
        return false
      }
      set({ currentJob: newJob(result.jobId, 'studio.cut', project.id) })
      return true
    } catch (error) {
      toast.error(errorMessage(error))
      return false
    }
  },

  recutClip: async (clipId, paddingSec) => {
    const project = get().project
    if (!project) return false
    try {
      const result = await call(window.api.studio.recut(project.id, clipId, paddingSec))
      if (result.jobId) {
        set({ currentJob: newJob(result.jobId, 'studio.cut', project.id) })
      }
      return result.jobId !== null
    } catch (error) {
      toast.error(errorMessage(error))
      return false
    }
  },

  saveClipEdits: async (clipId, patch) => {
    const project = get().project
    if (!project) return false
    try {
      const edits = await call(window.api.studio.saveEdits(project.id, clipId, patch))
      const current = get().studioState
      if (current) {
        set({
          studioState: {
            ...current,
            edits: { ...current.edits, [clipId]: edits }
          }
        })
      }
      await get().refreshProject(project.id)
      return true
    } catch (error) {
      toast.error(errorMessage(error))
      return false
    }
  },

  saveCaptionPreset: async (input) => {
    try {
      const preset = await call(window.api.studio.savePreset(input))
      await get().refreshStudioState()
      toast.success(`Saved “${preset.name}”`)
      return preset
    } catch (error) {
      toast.error(errorMessage(error))
      return null
    }
  },

  deleteCaptionPreset: async (id) => {
    try {
      const presets = await call(window.api.studio.deletePreset(id))
      const current = get().studioState
      if (current) {
        set({
          studioState: {
            ...current,
            presets,
            defaultPresetId: current.defaultPresetId === id ? 'bold-pop' : current.defaultPresetId
          }
        })
      }
      return true
    } catch (error) {
      toast.error(errorMessage(error))
      return false
    }
  },

  setDefaultCaptionPreset: async (id) => {
    try {
      const presets = await call(window.api.studio.setDefaultPreset(id))
      const current = get().studioState
      if (current) set({ studioState: { ...current, presets, defaultPresetId: id } })
      return true
    } catch (error) {
      toast.error(errorMessage(error))
      return false
    }
  },

  saveWatermark: async (input) => {
    try {
      const profile = await call(window.api.studio.saveWatermark(input))
      await get().refreshStudioState()
      toast.success(`Saved “${profile.name}”`)
      return profile
    } catch (error) {
      toast.error(errorMessage(error))
      return null
    }
  },

  deleteWatermark: async (id) => {
    try {
      const profiles = await call(window.api.studio.deleteWatermark(id))
      const current = get().studioState
      if (current) {
        set({
          studioState: {
            ...current,
            watermarkProfiles: profiles,
            defaultWatermarkProfileId:
              current.defaultWatermarkProfileId === id ? null : current.defaultWatermarkProfileId
          }
        })
      }
      return true
    } catch (error) {
      toast.error(errorMessage(error))
      return false
    }
  },

  setDefaultWatermark: async (id) => {
    try {
      const profiles = await call(window.api.studio.setDefaultWatermark(id))
      const current = get().studioState
      if (current) {
        set({
          studioState: {
            ...current,
            watermarkProfiles: profiles,
            defaultWatermarkProfileId: id
          }
        })
      }
      return true
    } catch (error) {
      toast.error(errorMessage(error))
      return false
    }
  },

  importWatermark: async (path) => {
    try {
      const result = await call(window.api.studio.importWatermark(path))
      return result.path
    } catch (error) {
      toast.error(errorMessage(error))
      return null
    }
  },

  exportClip: async (clipId) => {
    const project = get().project
    if (!project) return false
    try {
      const result = await call(window.api.studio.exportClip(project.id, clipId))
      set({
        exportQueue: [
          ...get().exportQueue.filter((item) => item.jobId !== result.jobId),
          {
            jobId: result.jobId,
            clipId: result.clipId,
            status: 'queued',
            progress: 0,
            stage: 'Queued',
            renderedFrames: 0,
            encodedFrames: 0,
            etaMs: null,
            startedAt: new Date().toISOString(),
            error: null
          }
        ],
        currentJob: newJob(result.jobId, 'studio.export', project.id)
      })
      return true
    } catch (error) {
      toast.error(errorMessage(error))
      return false
    }
  },

  exportAll: async (all = false) => {
    const project = get().project
    if (!project) return false
    try {
      const results = await call(window.api.studio.exportAll(project.id, all))
      const existing = get().exportQueue.filter(
        (item) => !results.some((result) => result.jobId === item.jobId)
      )
      const added = results.map((result) => ({
        jobId: result.jobId,
        clipId: result.clipId,
        status: 'queued' as const,
        progress: 0,
        stage: 'Queued' as const,
        renderedFrames: 0,
        encodedFrames: 0,
        etaMs: null,
        startedAt: new Date().toISOString(),
        error: null
      }))
      set({
        exportQueue: [...existing, ...added],
        currentJob: added[0]
          ? newJob(added[0].jobId, 'studio.export', project.id)
          : get().currentJob
      })
      return results.length > 0
    } catch (error) {
      toast.error(errorMessage(error))
      return false
    }
  },

  cancelExport: async (jobId) => {
    try {
      const { cancelled } = await call(window.api.jobs.cancel(jobId))
      if (cancelled) {
        set({
          exportQueue: get().exportQueue.map((item) =>
            item.jobId === jobId ? { ...item, status: 'cancelled', error: null } : item
          )
        })
      }
    } catch (error) {
      toast.error(errorMessage(error))
    }
  },

  openExport: async (clipId, reveal = false) => {
    const project = get().project
    if (!project) return
    try {
      await call(window.api.studio.openExport(project.id, clipId, reveal))
    } catch (error) {
      toast.error(errorMessage(error))
    }
  },

  openOutputFolder: async () => {
    const project = get().project
    if (!project) return
    try {
      await call(window.api.studio.openOutput(project.id))
    } catch (error) {
      toast.error(errorMessage(error))
    }
  },

  refreshCaptionsState: async (projectId) => {
    const id = projectId ?? get().project?.id
    if (!id) return null
    set({ captionsLoading: true })
    try {
      const state = await call(window.api.captions.state(id))
      set({ captionsState: state, captionsLoading: false })
      return state
    } catch {
      set({ captionsLoading: false })
      return null
    }
  },

  generateCaptions: async (clipId, platform, allowOverBudget) => {
    const project = get().project
    if (!project) return false
    try {
      const result = await call(
        window.api.captions.generate(project.id, clipId, platform, allowOverBudget)
      )
      set({ currentJob: newJob(result.jobId, 'captions.llm', project.id) })
      return true
    } catch (error) {
      toast.error(errorMessage(error))
      return false
    }
  },

  generateCaptionsBatch: async (clipIds, allowOverBudget) => {
    const project = get().project
    if (!project) return false
    try {
      const result = await call(
        window.api.captions.generateBatch(project.id, clipIds, allowOverBudget)
      )
      set({ currentJob: newJob(result.jobId, 'captions.llm', project.id) })
      return true
    } catch (error) {
      toast.error(errorMessage(error))
      return false
    }
  },

  saveCaptions: async (clipId, current) => {
    const project = get().project
    if (!project) return false
    try {
      const record = await call(window.api.captions.save(project.id, clipId, current))
      const state = get().captionsState
      if (state) {
        set({
          captionsState: {
            ...state,
            clips: state.clips.map((clip) => (clip.clipId === clipId ? { ...clip, record } : clip))
          }
        })
      }
      await get().refreshProject(project.id)
      return true
    } catch (error) {
      toast.error(errorMessage(error))
      return false
    }
  },

  restoreCaptionsHistory: async (clipId, index) => {
    const project = get().project
    if (!project) return false
    try {
      const record = await call(window.api.captions.restore(project.id, clipId, index))
      const state = get().captionsState
      if (state) {
        set({
          captionsState: {
            ...state,
            clips: state.clips.map((clip) => (clip.clipId === clipId ? { ...clip, record } : clip))
          }
        })
      }
      return true
    } catch (error) {
      toast.error(errorMessage(error))
      return false
    }
  },

  updateClip: async (index, patch) => {
    const project = get().project
    if (!project) return false
    try {
      const clipsState = await call(window.api.clips.update(project.id, index, patch))
      set({ clipsState })
      return true
    } catch (error) {
      toast.error(errorMessage(error))
      return false
    }
  },

  setClipSelection: async (indices) => {
    const project = get().project
    if (!project) return false
    try {
      const clipsState = await call(window.api.clips.setSelection(project.id, indices))
      set({ clipsState })
      return true
    } catch (error) {
      toast.error(errorMessage(error))
      return false
    }
  },

  uploadClipsJson: async (path, bucket) => {
    const project = get().project
    if (!project) return false
    try {
      const clipsState = await call(window.api.clips.upload(project.id, path, bucket))
      set({ clipsState })
      await get().refreshProject(project.id)
      toast.success('Clips JSON uploaded')
      return true
    } catch (error) {
      toast.error(errorMessage(error))
      return false
    }
  },

  removeClips: async () => {
    const project = get().project
    if (!project) return false
    try {
      const clipsState = await call(window.api.clips.remove(project.id))
      set({
        clipsState,
        clipsRaw: '',
        clipsReasoning: '',
        clipsFinishReason: null,
        currentClipsRunId: null
      })
      await get().refreshProject(project.id)
      toast.success('Clips removed')
      return true
    } catch (error) {
      toast.error(errorMessage(error))
      return false
    }
  },

  exportClips: async () => {
    const project = get().project
    if (!project) return
    try {
      const result = await call(window.api.clips.export(project.id))
      if (result.saved && result.path) {
        toast.success('Saved clips.json', { description: result.path })
      }
    } catch (error) {
      toast.error(errorMessage(error))
    }
  },

  handleClipsEvent: (event) => {
    const currentRun = get().currentClipsRunId
    if (currentRun && event.runId !== currentRun) return
    if (!currentRun) set({ currentClipsRunId: event.runId })
    if (event.kind === 'delta') {
      if (event.reasoning) {
        set({ clipsReasoning: get().clipsReasoning + event.text })
      } else {
        set({ clipsRaw: get().clipsRaw + event.text })
      }
    } else if (event.kind === 'finish') {
      set({ clipsFinishReason: event.finishReason })
    }
  },

  createProject: async (name) => {
    try {
      const project = await call(window.api.projects.create(name))
      const projects = await call(window.api.projects.list())
      set({
        projects,
        project,
        activeStep: furthestUnlockedStep(project.steps),
        transcriptionOutput: null,
        clipsState: null,
        studioState: null,
        exportQueue: [],
        currentClipsRunId: null,
        clipsRaw: '',
        clipsReasoning: '',
        clipsFinishReason: null,
        clipsStreaming: false
      })
      toast.success(`Created “${project.name}”`)
      return true
    } catch (error) {
      toast.error(errorMessage(error))
      return false
    }
  },

  openProject: async (id) => {
    try {
      const project = await call(window.api.projects.open(id))
      set({
        project,
        activeStep: furthestUnlockedStep(project.steps),
        transcriptionOutput: null,
        clipsState: null,
        studioState: null,
        exportQueue: [],
        currentClipsRunId: null,
        clipsRaw: '',
        clipsReasoning: '',
        clipsFinishReason: null,
        clipsStreaming: false
      })
      return true
    } catch (error) {
      toast.error(errorMessage(error))
      return false
    }
  },

  renameProject: async (name) => {
    const project = get().project
    if (!project) return false
    try {
      const updated = await call(window.api.projects.rename(project.id, name))
      const projects = await call(window.api.projects.list())
      set({ project: updated, projects })
      toast.success('Project renamed')
      return true
    } catch (error) {
      toast.error(errorMessage(error))
      return false
    }
  },

  deleteProject: async () => {
    const project = get().project
    if (!project) return false
    try {
      await call(window.api.projects.delete(project.id))
      const projects = await call(window.api.projects.list())
      set({
        project: null,
        projects,
        activeStep: 'source',
        transcriptionOutput: null,
        clipsState: null,
        studioState: null,
        exportQueue: [],
        currentClipsRunId: null,
        clipsRaw: '',
        clipsReasoning: '',
        clipsFinishReason: null,
        clipsStreaming: false
      })
      toast.success(`Moved “${project.name}” to Trash`)
      return true
    } catch (error) {
      toast.error(errorMessage(error))
      return false
    }
  },

  setActiveStep: (step) => set({ activeStep: step }),

  setStepStatus: async (step, status) => {
    const project = get().project
    if (!project) return false
    try {
      const updated = await call(window.api.projects.setStepStatus(project.id, step, status))
      const projects = await call(window.api.projects.list())
      const activeStep = status === 'done' ? (nextStepId(step) ?? step) : step
      set({ project: updated, projects, activeStep })
      return true
    } catch (error) {
      toast.error(errorMessage(error))
      return false
    }
  },

  startSourceUpload: async (path) => {
    const project = get().project
    if (!project) return false
    try {
      const { jobId } = await call(window.api.source.ingestUpload(project.id, path))
      const existing = get().currentJob
      set({
        currentJob:
          existing?.id === jobId
            ? { ...existing, projectId: project.id }
            : newJob(jobId, 'source.upload', project.id)
      })
      return true
    } catch (error) {
      toast.error(errorMessage(error))
      return false
    }
  },

  startSourceYoutube: async (url) => {
    const project = get().project
    if (!project) return false
    try {
      const { jobId } = await call(window.api.source.ingestYoutube(project.id, url))
      const existing = get().currentJob
      set({
        currentJob:
          existing?.id === jobId
            ? { ...existing, projectId: project.id }
            : newJob(jobId, 'source.youtube', project.id)
      })
      return true
    } catch (error) {
      toast.error(errorMessage(error))
      return false
    }
  },

  removeSource: async () => {
    const project = get().project
    if (!project) return false
    try {
      const updated = await call(window.api.source.remove(project.id))
      const projects = await call(window.api.projects.list())
      set({ project: updated, projects, activeStep: 'source' })
      toast.success('Source removed')
      return true
    } catch (error) {
      toast.error(errorMessage(error))
      return false
    }
  },

  installYtdlp: async () => {
    try {
      const { jobId } = await call(window.api.source.installYtdlp())
      const existing = get().currentJob
      set({
        currentJob: existing?.id === jobId ? existing : newJob(jobId, 'ytdlp.install')
      })
      return true
    } catch (error) {
      toast.error(errorMessage(error))
      return false
    }
  },

  updateYtdlp: async () => {
    try {
      const result = await call(window.api.source.updateYtdlp())
      if (result.jobId) {
        const existing = get().currentJob
        set({
          currentJob:
            existing?.id === result.jobId ? existing : newJob(result.jobId, 'ytdlp.update')
        })
      }
      return result.command
    } catch (error) {
      toast.error(errorMessage(error))
      return null
    }
  },

  installWhisper: async () => {
    try {
      const { jobId } = await call(window.api.transcription.install())
      const existing = get().currentJob
      set({
        currentJob: existing?.id === jobId ? existing : newJob(jobId, 'whisper.install')
      })
      return true
    } catch (error) {
      toast.error(errorMessage(error))
      return false
    }
  },

  downloadWhisperModel: async (model) => {
    try {
      const { jobId } = await call(window.api.transcription.downloadModel(model))
      const existing = get().currentJob
      set({
        currentJob: existing?.id === jobId ? existing : newJob(jobId, `whisper.model.${model}`)
      })
      return true
    } catch (error) {
      toast.error(errorMessage(error))
      return false
    }
  },

  deleteWhisperModel: async (model) => {
    try {
      const whisperState = await call(window.api.transcription.deleteModel(model))
      const settings = await call(window.api.settings.get())
      set({ whisperState, settings })
      toast.success(`Deleted ${model}`)
      return true
    } catch (error) {
      toast.error(errorMessage(error))
      return false
    }
  },

  selectWhisperModel: async (model) => {
    try {
      const settings = await call(window.api.transcription.selectModel(model))
      set({ settings })
      return true
    } catch (error) {
      toast.error(errorMessage(error))
      return false
    }
  },

  setTranscriptionLanguage: async (language) => {
    const project = get().project
    if (!project) return false
    try {
      const updated = await call(window.api.transcription.setLanguage(project.id, language))
      const projects = await call(window.api.projects.list())
      set({ project: updated, projects })
      return true
    } catch (error) {
      toast.error(errorMessage(error))
      return false
    }
  },

  startTranscription: async (model, disableGpu = false) => {
    const project = get().project
    if (!project) return false
    try {
      const { jobId } = await call(
        window.api.transcription.start(project.id, model, project.transcriptionLanguage, disableGpu)
      )
      const existing = get().currentJob
      set({
        currentJob:
          existing?.id === jobId
            ? { ...existing, projectId: project.id }
            : newJob(jobId, 'whisper.transcribe', project.id)
      })
      return true
    } catch (error) {
      toast.error(errorMessage(error))
      return false
    }
  },

  uploadSrt: async (path) => {
    const project = get().project
    if (!project) return null
    try {
      const result = await call(window.api.transcription.uploadSrt(project.id, path))
      const projects = await call(window.api.projects.list())
      set({ project: result.project, projects })
      await get().refreshTranscriptionOutput(project.id)
      toast.success('SRT uploaded — caption timing is approximate')
      return result.warnings
    } catch (error) {
      toast.error(errorMessage(error))
      return null
    }
  },

  removeTranscript: async () => {
    const project = get().project
    if (!project) return false
    try {
      const updated = await call(window.api.transcription.remove(project.id))
      const projects = await call(window.api.projects.list())
      set({ project: updated, projects, transcriptionOutput: null })
      toast.success('Transcript removed')
      return true
    } catch (error) {
      toast.error(errorMessage(error))
      return false
    }
  },

  exportTranscript: async (format) => {
    const project = get().project
    if (!project) return
    try {
      const result = await call(window.api.transcription.export(project.id, format))
      if (result.saved && result.path) {
        toast.success(`Saved ${format.toUpperCase()} transcript`, { description: result.path })
      }
    } catch (error) {
      toast.error(errorMessage(error))
    }
  },

  openModelsFolder: async () => {
    try {
      await call(window.api.transcription.revealModels())
    } catch (error) {
      toast.error(errorMessage(error))
    }
  },

  updateSettings: async (patch) => {
    const previous = get().settings
    try {
      const settings = await call(window.api.settings.update(patch))
      set({ settings })
      applyTheme(settings.theme)

      if (patch.workspaceDir && patch.workspaceDir !== previous?.workspaceDir) {
        const projects = await call(window.api.projects.list())
        const current = get().project
        if (current && !projects.some((candidate) => candidate.id === current.id)) {
          set({ projects, project: null, activeStep: 'source' })
        } else {
          set({ projects })
        }
      }

      toast.success('Settings saved')
      return true
    } catch (error) {
      toast.error(errorMessage(error))
      return false
    }
  },

  toggleTheme: async () => {
    const settings = get().settings
    if (!settings) return
    const theme: Theme = settings.theme === 'dark' ? 'light' : 'dark'
    applyTheme(theme)
    set({ settings: { ...settings, theme } })
    try {
      const updated = await call(window.api.settings.update({ theme }))
      set({ settings: updated })
    } catch (error) {
      applyTheme(settings.theme)
      set({ settings })
      toast.error(errorMessage(error))
    }
  },

  openProjectFolder: async () => {
    const project = get().project
    if (!project) return
    try {
      await call(window.api.projects.reveal(project.id))
      toast.success('Opened project folder in Finder')
    } catch (error) {
      toast.error(errorMessage(error))
    }
  },

  runDoctor: async () => {
    set({ doctorLoading: true })
    try {
      const doctorReport = await call(window.api.doctor.run())
      set({ doctorReport })
    } catch (error) {
      toast.error(errorMessage(error))
    } finally {
      set({ doctorLoading: false })
    }
  },

  startDemoJob: async () => {
    try {
      const { jobId } = await call(window.api.jobs.startDemo())
      const existing = get().currentJob
      if (existing?.id === jobId) {
        set({ logsOpen: true })
        return true
      }
      set({
        currentJob: {
          id: jobId,
          type: 'demo.sleep',
          projectId: null,
          status: 'running',
          progress: 0,
          logs: [],
          error: null
        },
        logsOpen: true
      })
      return true
    } catch (error) {
      toast.error(errorMessage(error))
      return false
    }
  },

  cancelJob: async () => {
    const job = get().currentJob
    if (!job || (job.status !== 'running' && job.status !== 'queued')) return
    try {
      const { cancelled } = await call(window.api.jobs.cancel(job.id))
      if (cancelled) {
        set({ currentJob: { ...job, status: 'cancelled' } })
      }
    } catch (error) {
      toast.error(errorMessage(error))
    }
  },

  setLogsOpen: (logsOpen) => set({ logsOpen }),

  handleJobEvent: (event) => {
    const current = get().currentJob

    if (event.kind === 'progress') {
      const queue = get().exportQueue
      if (queue.some((item) => item.jobId === event.jobId)) {
        set({
          exportQueue: queue.map((item) =>
            item.jobId === event.jobId
              ? {
                  ...item,
                  progress: event.progress,
                  stage: event.detail?.stage ?? item.stage,
                  renderedFrames: event.detail?.renderedFrames ?? item.renderedFrames,
                  encodedFrames: event.detail?.encodedFrames ?? item.encodedFrames,
                  etaMs: event.detail?.etaMs ?? item.etaMs
                }
              : item
          )
        })
      }
    }

    if (event.kind === 'status' && event.type === 'studio.export') {
      const queue = get().exportQueue
      const existing = queue.find((item) => item.jobId === event.jobId)
      const next = {
        jobId: event.jobId,
        clipId: existing?.clipId ?? '',
        status: event.status,
        progress: event.status === 'done' ? 1 : (existing?.progress ?? 0),
        stage:
          event.status === 'done'
            ? ('Done' as const)
            : event.status === 'failed' || event.status === 'cancelled'
              ? ('Failed' as const)
              : (existing?.stage ?? ('Queued' as const)),
        renderedFrames: existing?.renderedFrames ?? 0,
        encodedFrames: existing?.encodedFrames ?? 0,
        etaMs: event.status === 'done' ? 0 : (existing?.etaMs ?? null),
        startedAt: existing?.startedAt ?? new Date().toISOString(),
        error: event.error?.message ?? null
      }
      if (!existing) return
      set({
        exportQueue: queue.map((item) => (item.jobId === event.jobId ? next : item))
      })
      if (event.status === 'done') {
        const projectId = get().project?.id
        void get().refreshStudioState(projectId)
        void get().refreshProject(projectId)
      }
    }

    if (event.kind === 'status') {
      const sameJob = current?.id === event.jobId
      if (current && !sameJob) {
        const currentFinished =
          current.status === 'done' || current.status === 'failed' || current.status === 'cancelled'
        const starting = event.status === 'queued' || event.status === 'running'
        // A new job can start before the startDemo invoke resolves. Adopt its early
        // status/log events instead of dropping them, as long as the old job is finished.
        if (!(currentFinished && starting)) return
      }

      const base: CurrentJob =
        current && sameJob
          ? current
          : {
              id: event.jobId,
              type: event.type,
              projectId: null,
              status: 'queued',
              progress: 0,
              logs: [],
              error: null
            }
      const next: CurrentJob = {
        ...base,
        type: event.type,
        status: event.status,
        progress: event.status === 'done' ? 1 : base.progress,
        error: event.error?.message ?? null
      }
      set({ currentJob: next })

      if (current && sameJob) {
        const isSource = event.type.startsWith('source.')
        const isYtdlp = event.type.startsWith('ytdlp.')
        const isWhisper = event.type.startsWith('whisper.')
        const isClips = event.type === 'clips.llm'
        const isStudio = event.type === 'studio.cut'
        const isExport = event.type === 'studio.export'
        const isCaptions = event.type === 'captions.llm'
        if (event.status === 'failed') {
          toast.error(event.error?.message ?? 'Job failed')
          set({ logsOpen: true })
        } else if (event.status === 'done') {
          if (event.type === 'demo.sleep') toast.success('Demo job finished')
          else if (isSource) toast.success('Source ready')
          else if (isYtdlp) toast.success('yt-dlp updated')
          else if (event.type === 'whisper.install') toast.success('Whisper engine installed')
          else if (event.type.startsWith('whisper.model.'))
            toast.success('Whisper model downloaded')
          else if (event.type === 'whisper.transcribe') toast.success('Transcription ready')
          else if (isClips) toast.success('Clips ready')
          else if (isStudio) toast.success('Clips cut')
          else if (isExport) toast.success('Export ready')
          else if (isCaptions) toast.success('Captions ready')
          else toast.success('Job finished')
        } else if (event.status === 'cancelled') {
          toast.message('Job cancelled')
        }

        if (isSource || isYtdlp) {
          const projectId = next.projectId ?? undefined
          if (isSource) {
            void get()
              .refreshProject(projectId)
              .then((project) => {
                if (
                  event.status === 'done' &&
                  event.type === 'source.upload' &&
                  project?.uploadModeUsed === 'reference' &&
                  get().settings?.uploadMode === 'copy'
                ) {
                  toast.warning('Disk was too low — the original video is referenced in place.', {
                    duration: 7000
                  })
                }
              })
          }
          void get().refreshYtdlpStatus()
        }

        if (isWhisper) {
          const projectId = next.projectId ?? get().project?.id ?? undefined
          if (event.type === 'whisper.transcribe') {
            void get().refreshProject(projectId)
            void get().refreshTranscriptionOutput(projectId)
          }
          void (async () => {
            const state = await get().refreshWhisperState()
            if (event.status === 'done' && event.type.startsWith('whisper.model.') && state) {
              const downloaded = event.type.slice('whisper.model.'.length) as WhisperModel
              const preferred = get().settings?.whisperModel
              const preferredCached = state.models.some(
                (model) => model.id === preferred && model.cached
              )
              if (!preferredCached) {
                try {
                  const settings = await call(window.api.transcription.selectModel(downloaded))
                  set({ settings })
                } catch {
                  // The UI can still select a cached model manually.
                }
              }
            }
          })()
        }

        if (isClips) {
          const projectId = next.projectId ?? get().project?.id ?? undefined
          handleClipsRunEnd(event.status, {
            stopStreaming: () => set({ clipsStreaming: false }),
            onDone: () => {
              void get().refreshClipsState(projectId)
              void get().refreshProject(projectId)
            },
            onFailure: () => {
              void get().refreshClipsRuns(projectId)
            }
          })
        }

        if (isCaptions) {
          const projectId = next.projectId ?? get().project?.id ?? undefined
          if (
            event.status === 'done' ||
            event.status === 'failed' ||
            event.status === 'cancelled'
          ) {
            void get().refreshCaptionsState(projectId)
            void get().refreshProject(projectId)
          }
        }

        if (isStudio) {
          const projectId = next.projectId ?? get().project?.id ?? undefined
          if (
            event.status === 'done' ||
            event.status === 'failed' ||
            event.status === 'cancelled'
          ) {
            set({ studioLoading: false })
            void get().refreshStudioState(projectId)
          }
          if (event.status === 'done') {
            void get().refreshProject(projectId)
          }
        }
      }
      return
    }

    if (!current || current.id !== event.jobId) return

    if (event.kind === 'progress') {
      set({ currentJob: { ...current, progress: event.progress } })
      return
    }

    const logs = [...current.logs, { line: event.line, at: event.at }]
    if (logs.length > MAX_CLIENT_LOG_LINES) {
      logs.splice(0, logs.length - MAX_CLIENT_LOG_LINES)
    }
    set({ currentJob: { ...current, logs } })
  }
}))
