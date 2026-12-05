import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type { IpcRendererEvent } from 'electron'
import { IPC, JOB_EVENT_CHANNEL } from '../shared/ipc-channels'
import type { ClipForgeApi } from '../shared/ipc-api'
import type {
  IpcInvokeChannel,
  IpcInput,
  IpcOutput,
  IpcResult,
  JobEvent
} from '../shared/ipc-contract'

async function invoke<K extends IpcInvokeChannel>(
  channel: K,
  input: IpcInput<K>
): Promise<IpcResult<IpcOutput<K>>> {
  return (await ipcRenderer.invoke(channel, input)) as IpcResult<IpcOutput<K>>
}

const eventListeners = new Map<
  (event: JobEvent) => void,
  (event: IpcRendererEvent, payload: JobEvent) => void
>()
const clipsEventListeners = new Map<
  (event: import('../shared/clips/schema').ClipsStreamEvent) => void,
  (event: IpcRendererEvent, payload: import('../shared/clips/schema').ClipsStreamEvent) => void
>()

const api: ClipForgeApi = {
  app: {
    info: () => invoke(IPC.appInfo, undefined),
    openLogs: () => invoke(IPC.appOpenLogs, undefined)
  },
  settings: {
    get: () => invoke(IPC.settingsGet, undefined),
    update: (patch) => invoke(IPC.settingsUpdate, patch),
    pickFolder: (input = {}) => invoke(IPC.settingsPickFolder, input)
  },
  projects: {
    list: () => invoke(IPC.projectsList, undefined),
    get: (id) => invoke(IPC.projectsGet, { id }),
    create: (name) => invoke(IPC.projectsCreate, { name }),
    open: (id) => invoke(IPC.projectsOpen, { id }),
    rename: (id, name) => invoke(IPC.projectsRename, { id, name }),
    delete: (id) => invoke(IPC.projectsDelete, { id }),
    setStepStatus: (id, step, status) => invoke(IPC.projectsSetStepStatus, { id, step, status }),
    reveal: (id) => invoke(IPC.projectsReveal, { id })
  },
  secrets: {
    list: () => invoke(IPC.secretsList, undefined),
    add: (name, value) => invoke(IPC.secretsAdd, { name, value }),
    remove: (name) => invoke(IPC.secretsRemove, { name }),
    setActive: (name) => invoke(IPC.secretsSetActive, { name })
  },
  doctor: {
    run: () => invoke(IPC.doctorRun, undefined)
  },
  captions: {
    state: (projectId) => invoke(IPC.captionsState, { projectId }),
    estimate: (projectId, clipId, platform) =>
      invoke(IPC.captionsEstimate, { projectId, clipId, platform }),
    generate: (projectId, clipId, platform, allowOverBudget) =>
      invoke(IPC.captionsGenerate, { projectId, clipId, platform, allowOverBudget }),
    generateBatch: (projectId, clipIds, allowOverBudget) =>
      invoke(IPC.captionsGenerateBatch, { projectId, clipIds, allowOverBudget }),
    save: (projectId, clipId, current) => invoke(IPC.captionsSave, { projectId, clipId, current }),
    restore: (projectId, clipId, index) => invoke(IPC.captionsRestore, { projectId, clipId, index })
  },
  jobs: {
    startDemo: () => invoke(IPC.jobsStartDemo, undefined),
    cancel: (id) => invoke(IPC.jobsCancel, { id }),
    onEvent: (callback) => {
      const listener = (_event: IpcRendererEvent, payload: JobEvent): void => {
        callback(payload)
      }
      eventListeners.set(callback, listener)
      ipcRenderer.on(JOB_EVENT_CHANNEL, listener)
      return () => {
        const registered = eventListeners.get(callback)
        if (registered) {
          ipcRenderer.removeListener(JOB_EVENT_CHANNEL, registered)
          eventListeners.delete(callback)
        }
      }
    }
  },
  source: {
    inspect: (path) => invoke(IPC.sourceInspect, { path }),
    ingestUpload: (projectId, path) => invoke(IPC.sourceIngestUpload, { projectId, path }),
    ingestYoutube: (projectId, url) => invoke(IPC.sourceIngestYoutube, { projectId, url }),
    remove: (projectId) => invoke(IPC.sourceRemove, { projectId }),
    ytdlpStatus: () => invoke(IPC.sourceYtdlpStatus, undefined),
    installYtdlp: () => invoke(IPC.sourceYtdlpInstall, undefined),
    updateYtdlp: () => invoke(IPC.sourceYtdlpUpdate, undefined)
  },
  transcription: {
    state: () => invoke(IPC.transcriptionState, undefined),
    install: () => invoke(IPC.transcriptionInstall, undefined),
    downloadModel: (model) => invoke(IPC.transcriptionDownloadModel, { model }),
    deleteModel: (model) => invoke(IPC.transcriptionDeleteModel, { model }),
    selectModel: (model) => invoke(IPC.transcriptionSelectModel, { model }),
    setLanguage: (projectId, language) =>
      invoke(IPC.transcriptionSetLanguage, { projectId, language }),
    start: (projectId, model, language, disableGpu) =>
      invoke(IPC.transcriptionStart, { projectId, model, language, disableGpu }),
    output: (projectId) => invoke(IPC.transcriptionOutput, { projectId }),
    export: (projectId, format) => invoke(IPC.transcriptionExport, { projectId, format }),
    uploadSrt: (projectId, path) => invoke(IPC.transcriptionUploadSrt, { projectId, path }),
    remove: (projectId) => invoke(IPC.transcriptionRemove, { projectId }),
    revealModels: () => invoke(IPC.transcriptionRevealModels, undefined)
  },
  clips: {
    state: (projectId) => invoke(IPC.clipsState, { projectId }),
    estimate: (input) => invoke(IPC.clipsEstimate, input),
    start: (input) => invoke(IPC.clipsStart, input),
    continueRun: (projectId, runId) => invoke(IPC.clipsContinue, { projectId, runId }),
    fixup: (projectId, runId) => invoke(IPC.clipsFixup, { projectId, runId }),
    selectRun: (projectId, runId) => invoke(IPC.clipsSelectRun, { projectId, runId }),
    update: (projectId, index, patch) => invoke(IPC.clipsUpdate, { projectId, index, patch }),
    setSelection: (projectId, indices) => invoke(IPC.clipsSetSelection, { projectId, indices }),
    upload: (projectId, path, bucket) => invoke(IPC.clipsUpload, { projectId, path, bucket }),
    remove: (projectId) => invoke(IPC.clipsRemove, { projectId }),
    export: (projectId) => invoke(IPC.clipsExport, { projectId }),
    onEvent: (callback) => {
      const listener = (
        _event: IpcRendererEvent,
        payload: import('../shared/clips/schema').ClipsStreamEvent
      ): void => {
        callback(payload)
      }
      clipsEventListeners.set(callback, listener)
      ipcRenderer.on(IPC.clipsEvent, listener)
      return () => {
        const registered = clipsEventListeners.get(callback)
        if (registered) {
          ipcRenderer.removeListener(IPC.clipsEvent, registered)
          clipsEventListeners.delete(callback)
        }
      }
    }
  },
  studio: {
    state: (projectId) => invoke(IPC.studioState, { projectId }),
    ensureCuts: (projectId) => invoke(IPC.studioEnsureCuts, { projectId }),
    recut: (projectId, clipId, paddingSec) =>
      invoke(IPC.studioRecut, { projectId, clipId, paddingSec }),
    saveEdits: (projectId, clipId, patch) =>
      invoke(IPC.studioSaveEdits, { projectId, clipId, patch }),
    savePreset: (preset) => invoke(IPC.studioSavePreset, { preset }),
    deletePreset: (id) => invoke(IPC.studioDeletePreset, { id }),
    setDefaultPreset: (id) => invoke(IPC.studioSetDefaultPreset, { id }),
    saveWatermark: (profile) => invoke(IPC.studioWatermarkSave, { profile }),
    deleteWatermark: (id) => invoke(IPC.studioWatermarkDelete, { id }),
    setDefaultWatermark: (id) => invoke(IPC.studioWatermarkDefault, { id }),
    importWatermark: (path) => invoke(IPC.studioWatermarkImport, { path }),
    exportClip: (projectId, clipId) => invoke(IPC.studioExportClip, { projectId, clipId }),
    exportAll: (projectId, all) => invoke(IPC.studioExportAll, { projectId, all }),
    outputFolder: (projectId) => invoke(IPC.studioOutputFolder, { projectId }),
    openExport: (projectId, clipId, reveal) =>
      invoke(IPC.studioOpenExport, { projectId, clipId, reveal }),
    openOutput: (projectId) => invoke(IPC.studioOpenOutput, { projectId })
  },
  openrouter: {
    models: (force) => invoke(IPC.openrouterModels, { force }),
    testKey: () => invoke(IPC.openrouterTestKey, undefined),
    envStatus: () => invoke(IPC.openrouterEnvStatus, undefined),
    importEnv: () => invoke(IPC.openrouterImportEnv, undefined)
  },
  prompts: {
    list: () => invoke(IPC.promptsList, undefined),
    get: (id) => invoke(IPC.promptsGet, { id }),
    save: (input) => invoke(IPC.promptsSave, input),
    delete: (id) => invoke(IPC.promptsDelete, { id }),
    import: (path) => invoke(IPC.promptsImport, { path })
  },
  media: {
    url: (absPath) => invoke(IPC.mediaUrl, { absPath })
  },
  system: {
    copyText: (text) => invoke(IPC.systemCopyText, { text })
  },
  files: {
    getPathForFile: (file) =>
      webUtils.getPathForFile(file as Parameters<typeof webUtils.getPathForFile>[0])
  }
}

contextBridge.exposeInMainWorld('api', api)
