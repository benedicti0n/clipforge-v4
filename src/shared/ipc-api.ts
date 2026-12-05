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
  YtdlpStatus,
  ClipsEstimate,
  ClipsState,
  ClipsStreamEvent,
  KeyTestResult,
  OpenRouterModels,
  PromptBucket,
  PromptFile,
  PromptLibrary,
  CaptionPreset,
  ClipEdits,
  ClipEditsPatch,
  StudioCutResult,
  StudioState,
  WatermarkConfig,
  WatermarkProfile,
  ExportStartResult,
  CaptionsState,
  CaptionsRecord,
  CaptionsPlatforms,
  CaptionsEstimate,
  CaptionPlatform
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
    openLogs(): Result<{ opened: boolean; path: string }>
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
  readonly clips: {
    state(projectId: string): Result<ClipsState>
    estimate(input: {
      projectId: string
      model: string
      promptId: string
      bucket: PromptBucket
      maxClips: number
    }): Result<ClipsEstimate>
    start(input: {
      projectId: string
      model: string
      promptId: string
      bucket: PromptBucket
      maxClips: number
      allowOverBudget?: boolean
    }): Result<{ jobId: string; runId: string }>
    continueRun(projectId: string, runId: string): Result<{ jobId: string; runId: string }>
    fixup(projectId: string, runId: string): Result<{ jobId: string; runId: string }>
    selectRun(projectId: string, runId: string): Result<ClipsState>
    update(
      projectId: string,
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
    ): Result<ClipsState>
    setSelection(projectId: string, indices: number[]): Result<ClipsState>
    upload(projectId: string, path: string, bucket: PromptBucket): Result<ClipsState>
    remove(projectId: string): Result<ClipsState>
    export(projectId: string): Result<{ saved: boolean; path: string | null }>
    onEvent(callback: (event: ClipsStreamEvent) => void): () => void
  }
  readonly studio: {
    state(projectId: string): Result<StudioState>
    ensureCuts(projectId: string): Result<StudioCutResult>
    recut(projectId: string, clipId: string, paddingSec?: number): Result<StudioCutResult>
    saveEdits(projectId: string, clipId: string, patch: ClipEditsPatch): Result<ClipEdits>
    savePreset(input: {
      id?: string | null
      name: string
      style: import('./schemas/studio').CaptionStyle
    }): Result<CaptionPreset>
    deletePreset(id: string): Result<CaptionPreset[]>
    setDefaultPreset(id: string): Result<CaptionPreset[]>
    saveWatermark(input: {
      id?: string | null
      name: string
      config: WatermarkConfig
    }): Result<WatermarkProfile>
    deleteWatermark(id: string): Result<WatermarkProfile[]>
    setDefaultWatermark(id: string | null): Result<WatermarkProfile[]>
    importWatermark(path: string): Result<{ path: string }>
    exportClip(projectId: string, clipId: string): Result<ExportStartResult>
    exportAll(projectId: string): Result<ExportStartResult[]>
    outputFolder(projectId: string): Result<{ path: string }>
    openExport(
      projectId: string,
      clipId: string,
      reveal?: boolean
    ): Result<{ opened: boolean; path: string }>
    openOutput(projectId: string): Result<{ opened: boolean; path: string }>
  }
  readonly openrouter: {
    models(force?: boolean): Result<OpenRouterModels>
    testKey(): Result<KeyTestResult>
    envStatus(): Result<{ available: boolean }>
    importEnv(): Result<SecretSummary[]>
  }
  readonly prompts: {
    list(): Result<PromptLibrary>
    get(id: string): Result<PromptFile>
    save(input: {
      id?: string | null
      name: string
      bucket: PromptBucket
      content: string
    }): Result<PromptFile>
    delete(id: string): Result<PromptLibrary>
    import(path: string): Result<PromptFile>
  }
  readonly captions: {
    state(projectId: string): Result<CaptionsState>
    estimate(
      projectId: string,
      clipId: string,
      platform?: CaptionPlatform
    ): Result<CaptionsEstimate>
    generate(
      projectId: string,
      clipId: string,
      platform?: CaptionPlatform,
      allowOverBudget?: boolean
    ): Result<{
      jobId: string
      clipId: string
    }>
    generateBatch(
      projectId: string,
      clipIds: string[],
      allowOverBudget?: boolean
    ): Result<{ jobId: string }>
    save(projectId: string, clipId: string, current: CaptionsPlatforms): Result<CaptionsRecord>
    restore(projectId: string, clipId: string, index: number): Result<CaptionsRecord>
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
