import type {
  AppInfo,
  DoctorReport,
  IpcResult,
  JobEvent,
  Project,
  SecretSummary,
  Settings,
  SettingsPatch,
  SourceInspect,
  StepId,
  StepStatus,
  TranscriptionOutput,
  WhisperLanguage,
  WhisperModel,
  WhisperState,
  YtdlpStatus
} from './ipc-contract'

export interface PickFolderInput {
  title?: string
  defaultPath?: string
}

type Result<T> = Promise<IpcResult<T>>

/**
 * The typed surface exposed to the renderer as `window.api`.
 * Invoke methods return the raw IPC envelope; use `call()` from lib/api to unwrap it.
 */
export interface ClipForgeApi {
  readonly app: {
    info(): Result<AppInfo>
  }
  readonly settings: {
    get(): Result<Settings>
    update(patch: SettingsPatch): Result<Settings>
    pickFolder(input?: PickFolderInput): Result<{ path: string | null }>
  }
  readonly projects: {
    list(): Result<Project[]>
    get(id: string): Result<Project>
    create(name: string): Result<Project>
    open(id: string): Result<Project>
    rename(id: string, name: string): Result<Project>
    delete(id: string): Result<{ deleted: boolean }>
    setStepStatus(id: string, step: StepId, status: StepStatus): Result<Project>
    reveal(id: string): Result<{ opened: boolean }>
  }
  readonly secrets: {
    list(): Result<SecretSummary[]>
    add(name: string, value: string): Result<SecretSummary[]>
    remove(name: string): Result<SecretSummary[]>
    setActive(name: string | null): Result<SecretSummary[]>
  }
  readonly doctor: {
    run(): Result<DoctorReport>
  }
  readonly source: {
    inspect(path: string): Result<SourceInspect>
    ingestUpload(projectId: string, path: string): Result<{ jobId: string }>
    ingestYoutube(projectId: string, url: string): Result<{ jobId: string }>
    remove(projectId: string): Result<Project>
    ytdlpStatus(): Result<YtdlpStatus>
    installYtdlp(): Result<{ jobId: string }>
    updateYtdlp(): Result<{ jobId: string | null; command: string | null }>
  }
  readonly transcription: {
    state(): Result<WhisperState>
    install(): Result<{ jobId: string }>
    downloadModel(model: WhisperModel): Result<{ jobId: string }>
    deleteModel(model: WhisperModel): Result<WhisperState>
    selectModel(model: WhisperModel): Result<Settings>
    setLanguage(projectId: string, language: WhisperLanguage): Result<Project>
    start(
      projectId: string,
      model: WhisperModel,
      language: WhisperLanguage,
      disableGpu?: boolean
    ): Result<{ jobId: string }>
    output(projectId: string): Result<TranscriptionOutput>
    export(
      projectId: string,
      format: 'txt' | 'srt'
    ): Result<{ saved: boolean; path: string | null }>
    uploadSrt(projectId: string, path: string): Result<{ project: Project; warnings: string[] }>
    remove(projectId: string): Result<Project>
    revealModels(): Result<{ opened: boolean; path: string }>
  }
  readonly jobs: {
    startDemo(): Result<{ jobId: string }>
    cancel(id: string): Result<{ cancelled: boolean }>
    onEvent(callback: (event: JobEvent) => void): () => void
  }
  readonly media: {
    url(absPath: string): Result<string>
  }
  readonly system: {
    copyText(text: string): Result<{ copied: boolean }>
  }
  readonly files: {
    /** Electron webUtils path extraction for a File from drag/drop or a file input. */
    getPathForFile(file: unknown): string
  }
}
