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
  YtdlpStatus
} from '@shared/ipc-contract'
import { furthestUnlockedStep, nextStepId } from '@shared/project-steps'
import { call } from '@renderer/lib/api'
import { errorMessage } from '@renderer/lib/format'
import { applyTheme } from '@renderer/lib/theme'

export interface LogLine {
  line: string
  at: string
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

  boot: () => Promise<void>
  refreshProjects: () => Promise<Project[]>
  refreshProject: (id?: string) => Promise<Project | null>
  refreshYtdlpStatus: () => Promise<YtdlpStatus | null>
  refreshWhisperState: () => Promise<WhisperState | null>
  refreshTranscriptionOutput: (projectId?: string) => Promise<TranscriptionOutput | null>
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
  startTranscription: (disableGpu?: boolean) => Promise<boolean>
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
        transcriptionOutput: null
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

  createProject: async (name) => {
    try {
      const project = await call(window.api.projects.create(name))
      const projects = await call(window.api.projects.list())
      set({
        projects,
        project,
        activeStep: furthestUnlockedStep(project.steps),
        transcriptionOutput: null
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
      set({ project, activeStep: furthestUnlockedStep(project.steps), transcriptionOutput: null })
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
      set({ project: null, projects, activeStep: 'source', transcriptionOutput: null })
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

  startTranscription: async (disableGpu = false) => {
    const project = get().project
    const settings = get().settings
    if (!project || !settings) return false
    try {
      const { jobId } = await call(
        window.api.transcription.start(
          project.id,
          settings.whisperModel,
          project.transcriptionLanguage,
          disableGpu
        )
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
