import type {
  AppInfo,
  DoctorReport,
  JobEvent,
  Project,
  SecretSummary,
  Settings,
  SettingsPatch,
  StepId,
  StepStatus
} from './ipc-contract'

export interface PickFolderInput {
  title?: string
  defaultPath?: string
}

/** The typed surface exposed to the renderer as `window.api`. */
export interface ClipForgeApi {
  readonly app: {
    info(): Promise<AppInfo>
  }
  readonly settings: {
    get(): Promise<Settings>
    update(patch: SettingsPatch): Promise<Settings>
    pickFolder(input?: PickFolderInput): Promise<{ path: string | null }>
  }
  readonly projects: {
    list(): Promise<Project[]>
    create(name: string): Promise<Project>
    open(id: string): Promise<Project>
    rename(id: string, name: string): Promise<Project>
    delete(id: string): Promise<{ deleted: boolean }>
    setStepStatus(id: string, step: StepId, status: StepStatus): Promise<Project>
    reveal(id: string): Promise<{ opened: boolean }>
  }
  readonly secrets: {
    list(): Promise<SecretSummary[]>
    add(name: string, value: string): Promise<SecretSummary[]>
    remove(name: string): Promise<SecretSummary[]>
    setActive(name: string | null): Promise<SecretSummary[]>
  }
  readonly doctor: {
    run(): Promise<DoctorReport>
  }
  readonly jobs: {
    startDemo(): Promise<{ jobId: string }>
    cancel(id: string): Promise<{ cancelled: boolean }>
    onEvent(callback: (event: JobEvent) => void): () => void
  }
  readonly media: {
    url(absPath: string): Promise<string>
  }
  readonly system: {
    copyText(text: string): Promise<{ copied: boolean }>
  }
}
