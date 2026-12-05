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
import { saveTranscriptFile } from './export-save'
import type { JobManager } from '../jobs/job-manager'
import type { MediaServer } from '../media-server'
import type { Doctor } from '../doctor'
import type { AppPaths } from '../paths'
import type { ProjectStore } from '../stores/project-store'
import type { SecretStore } from '../stores/secret-store'
import type { SettingsStore } from '../stores/settings-store'
import type { SourceService } from '../services/source'
import type { WhisperService } from '../services/whisper'
import type { ClipsService } from '../services/clips'
import type { OpenRouterClient } from '../services/openrouter'
import type { PromptStore } from '../services/prompt-store'
import type { StudioService } from '../services/studio'
import type { WatermarkStore } from '../services/watermark'
import type { ExportService } from '../services/export'
import type { CaptionsService } from '../services/captions'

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
  clips: ClipsService
  openrouter: OpenRouterClient
  prompts: PromptStore
  studio: StudioService
  watermarks: WatermarkStore
  exporter: ExportService
  captions: CaptionsService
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
  const {
    settings,
    secrets,
    projects,
    jobs,
    media,
    doctor,
    source,
    whisper,
    clips,
    openrouter,
    prompts,
    studio,
    watermarks,
    exporter,
    captions,
    paths,
    isDev
  } = services

  const handlers: IpcHandlers = {
    'app:openLogs': async () => {
      const error = await shell.openPath(paths.logsDir)
      if (error) throw new AppError('OPEN_FOLDER_FAILED', error)
      return { opened: true, path: paths.logsDir }
    },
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
      return saveTranscriptFile(
        async (parentWindow, options) =>
          parentWindow
            ? dialog.showSaveDialog(parentWindow as BrowserWindow, options)
            : dialog.showSaveDialog(options),
        parent,
        {
          title: `Save ${input.format.toUpperCase()} transcript`,
          defaultPath: `${app.getPath('downloads')}/${fileName}`,
          filters: [
            {
              name: input.format === 'srt' ? 'SubRip subtitles' : 'Text',
              extensions: [input.format]
            }
          ]
        },
        content
      )
    },
    'transcription:uploadSrt': async (input) => whisper.uploadSrt(input.projectId, input.path),
    'transcription:remove': async (input) => whisper.removeTranscription(input.projectId),
    'transcription:revealModels': async () => {
      const folder = await whisper.revealModelsFolder()
      const error = await shell.openPath(folder)
      if (error) throw new AppError('OPEN_FOLDER_FAILED', error)
      return { opened: true, path: folder }
    },
    'clips:state': async (input) => clips.getState(input.projectId),
    'clips:estimate': async (input) => clips.estimate(input),
    'clips:start': async (input) => clips.start(input),
    'clips:continue': async (input) => clips.continueRun(input.projectId, input.runId),
    'clips:fixup': async (input) => clips.fixupRun(input.projectId, input.runId),
    'clips:selectRun': async (input) => clips.selectRun(input.projectId, input.runId),
    'clips:update': async (input) => clips.updateClip(input.projectId, input.index, input.patch),
    'clips:setSelection': async (input) => clips.setSelection(input.projectId, input.indices),
    'clips:upload': async (input) => clips.uploadJson(input.projectId, input.path, input.bucket),
    'clips:remove': async (input) => clips.removeClips(input.projectId),
    'clips:export': async (input, event) => {
      const { content, fileName } = await clips.buildExport(input.projectId)
      const parent = BrowserWindow.fromWebContents(event.sender)
      return saveTranscriptFile(
        async (parentWindow, options) =>
          parentWindow
            ? dialog.showSaveDialog(parentWindow as BrowserWindow, options)
            : dialog.showSaveDialog(options),
        parent,
        {
          title: 'Save clips JSON',
          defaultPath: `${app.getPath('downloads')}/${fileName}`,
          filters: [{ name: 'JSON', extensions: ['json'] }]
        },
        content
      )
    },
    'studio:state': async (input) => studio.getState(input.projectId),
    'studio:ensureCuts': async (input) => studio.ensureCuts(input.projectId),
    'studio:recut': async (input) => studio.recut(input.projectId, input.clipId, input.paddingSec),
    'studio:saveEdits': async (input) =>
      studio.saveEdits(input.projectId, input.clipId, input.patch),
    'studio:savePreset': async (input) => studio.savePreset(input.preset),
    'studio:deletePreset': async (input) => studio.deletePreset(input.id),
    'studio:setDefaultPreset': async (input) => studio.setDefaultPreset(input.id),
    'studio:watermarkSave': async (input) => watermarks.saveProfile(input.profile),
    'studio:watermarkDelete': async (input) => watermarks.deleteProfile(input.id),
    'studio:watermarkDefault': async (input) => watermarks.setDefault(input.id),
    'studio:watermarkImport': async (input) => ({
      path: await watermarks.importImage(input.path)
    }),
    'studio:exportClip': async (input) => exporter.start(input.projectId, input.clipId),
    'studio:exportAll': async (input) => exporter.startAll(input.projectId, input.all ?? false),
    'studio:outputFolder': async (input) => ({
      path: await exporter.outputFolderFor(input.projectId)
    }),
    'studio:openExport': async (input) =>
      exporter.openExport(input.projectId, input.clipId, input.reveal),
    'studio:openOutput': async (input) => exporter.openOutputFolder(input.projectId),
    'captions:state': async (input) => captions.getState(input.projectId),
    'captions:estimate': async (input) =>
      captions.estimate({
        projectId: input.projectId,
        clipId: input.clipId,
        platform: input.platform
      }),
    'captions:generate': async (input) =>
      captions.generate({
        projectId: input.projectId,
        clipId: input.clipId,
        platform: input.platform,
        allowOverBudget: input.allowOverBudget
      }),
    'captions:generateBatch': async (input) =>
      captions.generateBatch(input.projectId, input.clipIds, input.allowOverBudget),
    'captions:save': async (input) => captions.save(input.projectId, input.clipId, input.current),
    'captions:restore': async (input) =>
      captions.restore(input.projectId, input.clipId, input.index),
    'openrouter:models': async (input) => openrouter.getModels(input.force ?? false),
    'openrouter:testKey': async () => {
      const active = await secrets.getActive()
      if (!active) throw new AppError('NO_API_KEY', 'Add an OpenRouter API key first')
      return openrouter.testKey(active.value)
    },
    'openrouter:envStatus': async () => ({
      available: Boolean(process.env.OPENROUTER_API_KEY)
    }),
    'openrouter:importEnv': async () => {
      const key = process.env.OPENROUTER_API_KEY
      if (!key) throw new AppError('NO_ENV_KEY', 'OPENROUTER_API_KEY is not set')
      return secrets.add('env', key)
    },
    'prompts:list': async () => prompts.list(),
    'prompts:get': async (input) => prompts.get(input.id),
    'prompts:save': async (input) => prompts.saveCustom(input),
    'prompts:delete': async (input) => prompts.deleteCustom(input.id),
    'prompts:import': async (input) => prompts.importCustom(input.path),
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
