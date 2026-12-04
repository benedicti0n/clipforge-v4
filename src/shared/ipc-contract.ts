import type { z } from 'zod'
import { z as zod } from 'zod'
import { IPC } from './ipc-channels'
import { DoctorReportSchema } from './schemas/doctor'
import { JobEventSchema } from './schemas/jobs'
import { ProjectSchema, StepIdSchema, StepStatusSchema } from './schemas/project'
import {
  SecretAddInputSchema,
  SecretNameInputSchema,
  SecretSetActiveInputSchema,
  SecretSummarySchema
} from './schemas/secrets'
import { SourceInspectSchema, YtdlpResultSchema, YtdlpStatusSchema } from './schemas/source'
import {
  TranscriptionOutputSchema,
  WhisperLanguageSchema,
  WhisperModelSchema,
  WhisperStateSchema
} from './schemas/transcription'
import { SettingsPatchSchema, SettingsSchema } from './schemas/settings'

const invoke = <I extends z.ZodType, O extends z.ZodType>(input: I, output: O) => ({
  kind: 'invoke' as const,
  input,
  output
})

const ProjectIdSchema = zod.object({ id: zod.string().min(1) })
const SourceProjectIdSchema = zod.object({ projectId: zod.string().min(1) })
const ProjectNameSchema = zod.object({ name: zod.string().trim().min(1).max(120) })

export const AppInfoSchema = zod.object({
  appVersion: zod.string(),
  electronVersion: zod.string(),
  chromeVersion: zod.string(),
  nodeVersion: zod.string(),
  platform: zod.string(),
  arch: zod.string(),
  isDev: zod.boolean(),
  userDataDir: zod.string(),
  workspaceDir: zod.string(),
  outputDir: zod.string(),
  mediaPort: zod.number().int()
})

export const PickFolderInputSchema = zod.object({
  title: zod.string().optional(),
  defaultPath: zod.string().optional()
})

export const PickFolderOutputSchema = zod.object({
  path: zod.string().nullable()
})

/**
 * The single source of truth for the typed IPC surface.
 * Invoke channels carry zod input/output schemas; the job event channel carries its payload schema.
 */
export const ipcContract = {
  [IPC.appInfo]: invoke(zod.void(), AppInfoSchema),
  [IPC.settingsGet]: invoke(zod.void(), SettingsSchema),
  [IPC.settingsUpdate]: invoke(SettingsPatchSchema, SettingsSchema),
  [IPC.settingsPickFolder]: invoke(PickFolderInputSchema, PickFolderOutputSchema),
  [IPC.projectsList]: invoke(zod.void(), zod.array(ProjectSchema)),
  [IPC.projectsGet]: invoke(ProjectIdSchema, ProjectSchema),
  [IPC.projectsCreate]: invoke(ProjectNameSchema, ProjectSchema),
  [IPC.projectsOpen]: invoke(ProjectIdSchema, ProjectSchema),
  [IPC.projectsRename]: invoke(
    ProjectIdSchema.extend({ name: zod.string().trim().min(1).max(120) }),
    ProjectSchema
  ),
  [IPC.projectsDelete]: invoke(ProjectIdSchema, zod.object({ deleted: zod.boolean() })),
  [IPC.projectsSetStepStatus]: invoke(
    ProjectIdSchema.extend({ step: StepIdSchema, status: StepStatusSchema }),
    ProjectSchema
  ),
  [IPC.projectsReveal]: invoke(ProjectIdSchema, zod.object({ opened: zod.boolean() })),
  [IPC.secretsList]: invoke(zod.void(), zod.array(SecretSummarySchema)),
  [IPC.secretsAdd]: invoke(SecretAddInputSchema, zod.array(SecretSummarySchema)),
  [IPC.secretsRemove]: invoke(SecretNameInputSchema, zod.array(SecretSummarySchema)),
  [IPC.secretsSetActive]: invoke(SecretSetActiveInputSchema, zod.array(SecretSummarySchema)),
  [IPC.doctorRun]: invoke(zod.void(), DoctorReportSchema),
  [IPC.sourceInspect]: invoke(zod.object({ path: zod.string().min(1) }), SourceInspectSchema),
  [IPC.sourceIngestUpload]: invoke(
    SourceProjectIdSchema.extend({ path: zod.string().min(1) }),
    zod.object({ jobId: zod.string() })
  ),
  [IPC.sourceIngestYoutube]: invoke(
    SourceProjectIdSchema.extend({ url: zod.string().min(1) }),
    zod.object({ jobId: zod.string() })
  ),
  [IPC.sourceRemove]: invoke(SourceProjectIdSchema, ProjectSchema),
  [IPC.sourceYtdlpStatus]: invoke(zod.void(), YtdlpStatusSchema),
  [IPC.sourceYtdlpInstall]: invoke(zod.void(), zod.object({ jobId: zod.string() })),
  [IPC.sourceYtdlpUpdate]: invoke(zod.void(), YtdlpResultSchema),
  [IPC.transcriptionState]: invoke(zod.void(), WhisperStateSchema),
  [IPC.transcriptionInstall]: invoke(zod.void(), zod.object({ jobId: zod.string() })),
  [IPC.transcriptionDownloadModel]: invoke(
    zod.object({ model: WhisperModelSchema }),
    zod.object({ jobId: zod.string() })
  ),
  [IPC.transcriptionDeleteModel]: invoke(
    zod.object({ model: WhisperModelSchema }),
    WhisperStateSchema
  ),
  [IPC.transcriptionSelectModel]: invoke(zod.object({ model: WhisperModelSchema }), SettingsSchema),
  [IPC.transcriptionSetLanguage]: invoke(
    SourceProjectIdSchema.extend({ language: WhisperLanguageSchema }),
    ProjectSchema
  ),
  [IPC.transcriptionStart]: invoke(
    SourceProjectIdSchema.extend({
      model: WhisperModelSchema,
      language: WhisperLanguageSchema,
      disableGpu: zod.boolean().optional()
    }),
    zod.object({ jobId: zod.string() })
  ),
  [IPC.transcriptionOutput]: invoke(SourceProjectIdSchema, TranscriptionOutputSchema),
  [IPC.transcriptionExport]: invoke(
    SourceProjectIdSchema.extend({ format: zod.enum(['txt', 'srt']) }),
    zod.object({ saved: zod.boolean(), path: zod.string().nullable() })
  ),
  [IPC.transcriptionUploadSrt]: invoke(
    SourceProjectIdSchema.extend({ path: zod.string().min(1) }),
    zod.object({ project: ProjectSchema, warnings: zod.array(zod.string()) })
  ),
  [IPC.transcriptionRemove]: invoke(SourceProjectIdSchema, ProjectSchema),
  [IPC.transcriptionRevealModels]: invoke(
    zod.void(),
    zod.object({ opened: zod.boolean(), path: zod.string() })
  ),
  [IPC.jobsStartDemo]: invoke(zod.void(), zod.object({ jobId: zod.string() })),
  [IPC.jobsCancel]: invoke(ProjectIdSchema, zod.object({ cancelled: zod.boolean() })),
  [IPC.mediaUrl]: invoke(zod.object({ absPath: zod.string().min(1) }), zod.string()),
  [IPC.systemCopyText]: invoke(
    zod.object({ text: zod.string() }),
    zod.object({ copied: zod.boolean() })
  ),
  [IPC.jobEvent]: { kind: 'event' as const, payload: JobEventSchema }
} as const

export type IpcContract = typeof ipcContract
export type IpcChannel = keyof IpcContract
export type IpcInvokeChannel = {
  [K in IpcChannel]: (typeof ipcContract)[K] extends { kind: 'invoke' } ? K : never
}[IpcChannel]
export type IpcInvokeDefinition<K extends IpcInvokeChannel> = Extract<
  (typeof ipcContract)[K],
  { kind: 'invoke' }
>
export type IpcInput<K extends IpcInvokeChannel> = z.input<IpcInvokeDefinition<K>['input']>
export type IpcOutput<K extends IpcInvokeChannel> = z.output<IpcInvokeDefinition<K>['output']>

export interface IpcError {
  code: string
  message: string
}

export type IpcResult<T> = { ok: true; data: T } | { ok: false; error: IpcError }

export type AppInfo = z.output<typeof AppInfoSchema>
export {
  DoctorReportSchema,
  JobEventSchema,
  ProjectSchema,
  SecretSummarySchema,
  SettingsPatchSchema,
  SettingsSchema
}
export type { DoctorCheck, DoctorReport } from './schemas/doctor'
export type { JobEvent, JobSnapshot, JobStatus } from './schemas/jobs'
export type { Project, Source, Transcription } from './schemas/project'
export type { SecretSummary } from './schemas/secrets'
export type { SourceInspect, SourceMeta, YtdlpStatus } from './schemas/source'
export type {
  Segment,
  TranscriptionOutput,
  WhisperEngineStatus,
  WhisperLanguage,
  WhisperModel,
  WhisperModelInfo,
  WhisperState,
  Word
} from './schemas/transcription'
export type { Settings, SettingsPatch, Theme, UploadMode } from './schemas/settings'
export type { StepId, StepState, StepStatus } from './project-steps'
