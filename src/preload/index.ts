import { contextBridge, ipcRenderer } from 'electron'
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

class RendererApiError extends Error {
  readonly code: string

  constructor(code: string, message: string) {
    super(message)
    this.name = 'ApiError'
    this.code = code
  }
}

async function invoke<K extends IpcInvokeChannel>(
  channel: K,
  input: IpcInput<K>
): Promise<IpcOutput<K>> {
  const result = (await ipcRenderer.invoke(channel, input)) as IpcResult<IpcOutput<K>>
  if (!result || typeof result !== 'object' || !('ok' in result)) {
    throw new RendererApiError('BAD_RESPONSE', `Invalid IPC response for ${channel}`)
  }
  if (!result.ok) {
    throw new RendererApiError(result.error.code, result.error.message)
  }
  return result.data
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
  media: {
    url: (absPath) => invoke(IPC.mediaUrl, { absPath })
  },
  system: {
    copyText: (text) => invoke(IPC.systemCopyText, { text })
  }
}

contextBridge.exposeInMainWorld('api', api)
