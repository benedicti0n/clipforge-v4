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

const api: ClipForgeApi = {
  app: {
    info: () => invoke(IPC.appInfo, undefined)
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
