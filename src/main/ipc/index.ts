import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  app,
  BrowserWindow,
  clipboard,
  dialog,
  ipcMain,
  shell,
  type IpcMainInvokeEvent
} from 'electron'
import { AppError } from '@shared/errors'
import {
  ipcContract,
  type IpcChannel,
  type IpcInput,
  type IpcInvokeChannel,
  type IpcOutput,
  type IpcResult
} from '@shared/ipc-contract'
import { demoSleepRunner } from '../jobs/demo-job'
import { pickFolder } from './folder-picker'
import type { JobManager } from '../jobs/job-manager'
import type { MediaServer } from '../media-server'
import type { Doctor } from '../doctor'
import type { AppPaths } from '../paths'
import type { ProjectStore } from '../stores/project-store'
import type { SecretStore } from '../stores/secret-store'
import type { SettingsStore } from '../stores/settings-store'
import type { SourceService } from '../services/source'
import type { WhisperService } from '../services/whisper'

export interface IpcServices {
  paths: AppPaths
  settings: SettingsStore
  secrets: SecretStore
  projects: ProjectStore
  jobs: JobManager
  media: MediaServer
  doctor: Doctor
  source: SourceService
  whisper: WhisperService
  isDev: boolean
}

type IpcHandlers = {
  [K in IpcInvokeChannel]: (input: IpcInput<K>, event: IpcMainInvokeEvent) => Promise<IpcOutput<K>>
}

function formatIssues(error: { issues: Array<{ path: PropertyKey[]; message: string }> }): string {
  return error.issues
    .map((issue) => `${issue.path.map(String).join('.') || 'input'}: ${issue.message}`)
    .join('; ')
}

function invalid(code: string, message: string): IpcResult<never> {
  return { ok: false, error: { code, message } }
}

export function registerIpcHandlers(services: IpcServices): void {
  const { settings, secrets, projects, jobs, media, doctor, source, whisper, paths, isDev } =
    services

  const handlers: IpcHandlers = {
    'app:info': async () => ({
      appVersion: app.getVersion(),
      electronVersion: process.versions.electron ?? 'unknown',
      chromeVersion: process.versions.chrome ?? 'unknown',
      nodeVersion: process.versions.node ?? 'unknown',
      platform: process.platform,
      arch: process.arch,
      isDev,
      userDataDir: paths.userDataDir,
      workspaceDir: settings.get().workspaceDir,
      outputDir: settings.get().outputDir,
      mediaPort: media.address().port
    }),
    'settings:get': async () => settings.get(),
    'settings:update': async (input) => settings.update(input),
    'settings:pickFolder': async (input, event) => {
      const parent = BrowserWindow.fromWebContents(event.sender)
      return pickFolder(
        async (parentWindow, options) => {
          const electronOptions = { ...options, properties: [...options.properties] }
          return parentWindow
            ? dialog.showOpenDialog(parentWindow as BrowserWindow, electronOptions)
            : dialog.showOpenDialog(electronOptions)
        },
        parent,
        input,
        settings.get().workspaceDir
      )
    },
    'projects:list': async () => projects.list(),
    'projects:get': async (input) => projects.get(input.id),
    'projects:create': async (input) => projects.create(input.name),
    'projects:open': async (input) => projects.open(input.id),
    'projects:rename': async (input) => projects.rename(input.id, input.name),
    'projects:delete': async (input) => ({ deleted: await projects.delete(input.id) }),
    'projects:setStepStatus': async (input) =>
      projects.setStepStatus(input.id, input.step, input.status),
    'projects:reveal': async (input) => {
      const directory = await projects.directoryFor(input.id)
      const error = await shell.openPath(directory)
      if (error) {
        throw new AppError('OPEN_FOLDER_FAILED', error)
      }
      return { opened: true }
    },
    'secrets:list': async () => secrets.list(),
    'secrets:add': async (input) => secrets.add(input.name, input.value),
    'secrets:remove': async (input) => secrets.remove(input.name),
    'secrets:setActive': async (input) => secrets.setActive(input.name),
    'doctor:run': async () => doctor.run(),
    'source:inspect': async (input) => source.inspect(input.path),
    'source:ingestUpload': async (input) => source.startUpload(input.projectId, input.path),
    'source:ingestYoutube': async (input) => source.startYoutube(input.projectId, input.url),
    'source:remove': async (input) => source.removeSource(input.projectId),
    'source:ytdlpStatus': async () => source.ytdlpStatus(),
    'source:ytdlpInstall': async () => source.startYtdlpInstall(),
    'source:ytdlpUpdate': async () => source.startYtdlpUpdate(),
    'transcription:state': async () => whisper.getState(),
    'transcription:install': async () => whisper.installEngine(),
    'transcription:downloadModel': async (input) => whisper.downloadModel(input.model),
    'transcription:deleteModel': async (input) => whisper.deleteModel(input.model),
    'transcription:selectModel': async (input) => {
      await whisper.selectModel(input.model)
      return settings.get()
    },
    'transcription:setLanguage': async (input) =>
      whisper.setLanguage(input.projectId, input.language),
    'transcription:start': async (input) =>
      whisper.startTranscription(input.projectId, {
        model: input.model,
        language: input.language,
        disableGpu: input.disableGpu
      }),
    'transcription:output': async (input) => whisper.getOutput(input.projectId),
    'transcription:export': async (input, event) => {
      const { content, fileName } = await whisper.buildExport(input.projectId, input.format)
      const parent = BrowserWindow.fromWebContents(event.sender)
      const options = {
        title: `Save ${input.format.toUpperCase()} transcript`,
        defaultPath: join(app.getPath('downloads'), fileName),
        filters: [
          {
            name: input.format === 'srt' ? 'SubRip subtitles' : 'Text',
            extensions: [input.format]
          }
        ]
      }
      const result = parent
        ? await dialog.showSaveDialog(parent, options)
        : await dialog.showSaveDialog(options)
      if (result.canceled || !result.filePath) return { saved: false, path: null }
      await writeFile(result.filePath, content, 'utf8')
      return { saved: true, path: result.filePath }
    },
    'transcription:uploadSrt': async (input) => whisper.uploadSrt(input.projectId, input.path),
    'transcription:remove': async (input) => whisper.removeTranscription(input.projectId),
    'transcription:revealModels': async () => {
      const folder = await whisper.revealModelsFolder()
      const error = await shell.openPath(folder)
      if (error) throw new AppError('OPEN_FOLDER_FAILED', error)
      return { opened: true, path: folder }
    },
    'jobs:startDemo': async () => {
      if (!isDev) {
        throw new AppError('NOT_AVAILABLE', 'Demo jobs are only available in development')
      }
      return { jobId: jobs.start('demo.sleep', demoSleepRunner) }
    },
    'jobs:cancel': async (input) => ({ cancelled: jobs.cancel(input.id) }),
    'media:url': async (input) => media.urlFor(input.absPath),
    'system:copyText': async (input) => {
      clipboard.writeText(input.text)
      return { copied: true }
    }
  }

  for (const channel of Object.keys(ipcContract) as IpcChannel[]) {
    const definition = ipcContract[channel]
    if (definition.kind !== 'invoke') continue

    const invokeChannel = channel as IpcInvokeChannel
    const handler = handlers[invokeChannel] as (
      input: unknown,
      event: IpcMainInvokeEvent
    ) => Promise<unknown>

    ipcMain.handle(channel, async (event, rawInput): Promise<IpcResult<unknown>> => {
      try {
        const input = definition.input.safeParse(rawInput)
        if (!input.success) {
          return invalid('INVALID_INPUT', formatIssues(input.error))
        }

        const output = await handler(input.data, event)
        const validated = definition.output.safeParse(output)
        if (!validated.success) {
          console.error(`[ipc] ${channel} produced invalid output`, validated.error.issues)
          return invalid('INVALID_OUTPUT', 'Main process produced an invalid response')
        }
        return { ok: true, data: validated.data }
      } catch (error) {
        if (error instanceof AppError) {
          return invalid(error.code, error.message)
        }
        console.error(`[ipc] ${channel} failed`, error)
        return invalid('INTERNAL_ERROR', error instanceof Error ? error.message : 'Unknown error')
      }
    })
  }
}
