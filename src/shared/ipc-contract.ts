import type { z } from 'zod'
import { z as zod } from 'zod'
import { IPC } from './ipc-channels'
import {
  ClipsEditPatchSchema,
  ClipsEstimateSchema,
  ClipsStateSchema,
  ClipsStreamEventSchema,
  KeyTestResultSchema,
  OpenRouterModelsSchema,
  PromptBucketSchema,
  PromptFileSchema,
  PromptLibrarySchema
} from './clips/schema'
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
import {
  CaptionPlatformSchema,
  CaptionsEstimateSchema,
  CaptionsPlatformsSchema,
  CaptionsRecordSchema,
  CaptionsStateSchema
} from './captions/schema'
import {
  CaptionPresetInputSchema,
  CaptionPresetSchema,
  ClipEditsPatchSchema,
  ClipEditsSchema,
  StudioCutResultSchema,
  StudioStateSchema,
  WatermarkConfigSchema,
  WatermarkProfileSchema,
  ExportStartResultSchema
} from './schemas/studio'

const invoke = <I extends z.ZodType, O extends z.ZodType>(input: I, output: O) => ({
  kind: 'invoke' as const,
  input,
  output
})

const ProjectIdSchema = zod.object({ id: zod.string().min(1) })
const SourceProjectIdSchema = zod.object({ projectId: zod.string().min(1) })
const ProjectNameSchema = zod.object({ name: zod.string().trim().min(1).max(120) })
const ClipsStartSchema = zod.object({
  projectId: zod.string().min(1),
  model: zod.string().min(1),
  promptId: zod.string().min(1),
  bucket: PromptBucketSchema,
  allowOverBudget: zod.boolean().optional()
})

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
  [IPC.appOpenLogs]: invoke(zod.void(), zod.object({ opened: zod.boolean(), path: zod.string() })),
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
  [IPC.clipsState]: invoke(SourceProjectIdSchema, ClipsStateSchema),
  [IPC.clipsEstimate]: invoke(ClipsStartSchema, ClipsEstimateSchema),
  [IPC.clipsStart]: invoke(
    ClipsStartSchema,
    zod.object({ jobId: zod.string(), runId: zod.string() })
  ),
  [IPC.clipsContinue]: invoke(
    SourceProjectIdSchema.extend({ runId: zod.string() }),
    zod.object({ jobId: zod.string(), runId: zod.string() })
  ),
  [IPC.clipsFixup]: invoke(
    SourceProjectIdSchema.extend({ runId: zod.string() }),
    zod.object({ jobId: zod.string(), runId: zod.string() })
  ),
  [IPC.clipsSelectRun]: invoke(
    SourceProjectIdSchema.extend({ runId: zod.string() }),
    ClipsStateSchema
  ),
  [IPC.clipsUpdate]: invoke(
    SourceProjectIdSchema.extend({
      index: zod.number().int().nonnegative(),
      patch: ClipsEditPatchSchema
    }),
    ClipsStateSchema
  ),
  [IPC.clipsSetSelection]: invoke(
    SourceProjectIdSchema.extend({ indices: zod.array(zod.number().int().nonnegative()) }),
    ClipsStateSchema
  ),
  [IPC.clipsUpload]: invoke(
    SourceProjectIdSchema.extend({ path: zod.string().min(1), bucket: PromptBucketSchema }),
    ClipsStateSchema
  ),
  [IPC.clipsRemove]: invoke(SourceProjectIdSchema, ClipsStateSchema),
  [IPC.clipsExport]: invoke(
    SourceProjectIdSchema,
    zod.object({ saved: zod.boolean(), path: zod.string().nullable() })
  ),
  [IPC.openrouterModels]: invoke(
    zod.object({ force: zod.boolean().optional() }),
    OpenRouterModelsSchema
  ),
  [IPC.openrouterTestKey]: invoke(zod.void(), KeyTestResultSchema),
  [IPC.openrouterEnvStatus]: invoke(zod.void(), zod.object({ available: zod.boolean() })),
  [IPC.openrouterImportEnv]: invoke(zod.void(), zod.array(SecretSummarySchema)),
  [IPC.promptsList]: invoke(zod.void(), PromptLibrarySchema),
  [IPC.promptsGet]: invoke(zod.object({ id: zod.string().min(1) }), PromptFileSchema),
  [IPC.promptsSave]: invoke(
    zod.object({
      id: zod.string().nullable().optional(),
      name: zod.string().trim().min(1).max(120),
      bucket: PromptBucketSchema,
      content: zod.string().min(1)
    }),
    PromptFileSchema
  ),
  [IPC.promptsDelete]: invoke(zod.object({ id: zod.string().min(1) }), PromptLibrarySchema),
  [IPC.promptsImport]: invoke(zod.object({ path: zod.string().min(1) }), PromptFileSchema),
  [IPC.studioState]: invoke(SourceProjectIdSchema, StudioStateSchema),
  [IPC.studioEnsureCuts]: invoke(SourceProjectIdSchema, StudioCutResultSchema),
  [IPC.studioRecut]: invoke(
    SourceProjectIdSchema.extend({
      clipId: zod.string().min(1),
      paddingSec: zod.number().min(0).max(60).optional()
    }),
    StudioCutResultSchema
  ),
  [IPC.studioSaveEdits]: invoke(
    SourceProjectIdSchema.extend({ clipId: zod.string().min(1), patch: ClipEditsPatchSchema }),
    ClipEditsSchema
  ),
  [IPC.studioSavePreset]: invoke(
    zod.object({ preset: CaptionPresetInputSchema }),
    CaptionPresetSchema
  ),
  [IPC.studioDeletePreset]: invoke(
    zod.object({ id: zod.string().min(1) }),
    zod.array(CaptionPresetSchema)
  ),
  [IPC.studioSetDefaultPreset]: invoke(
    zod.object({ id: zod.string().min(1) }),
    zod.array(CaptionPresetSchema)
  ),
  [IPC.studioWatermarkSave]: invoke(
    zod.object({
      profile: zod.object({
        id: zod.string().nullable().optional(),
        name: zod.string().trim().min(1).max(80),
        config: WatermarkConfigSchema
      })
    }),
    WatermarkProfileSchema
  ),
  [IPC.studioWatermarkDelete]: invoke(
    zod.object({ id: zod.string().min(1) }),
    zod.array(WatermarkProfileSchema)
  ),
  [IPC.studioWatermarkDefault]: invoke(
    zod.object({ id: zod.string().min(1).nullable() }),
    zod.array(WatermarkProfileSchema)
  ),
  [IPC.studioWatermarkImport]: invoke(
    zod.object({ path: zod.string().min(1) }),
    zod.object({ path: zod.string() })
  ),
  [IPC.studioExportClip]: invoke(
    SourceProjectIdSchema.extend({ clipId: zod.string().min(1) }),
    ExportStartResultSchema
  ),
  [IPC.studioExportAll]: invoke(
    SourceProjectIdSchema.extend({ all: zod.boolean().optional() }),
    zod.array(ExportStartResultSchema)
  ),
  [IPC.studioOutputFolder]: invoke(SourceProjectIdSchema, zod.object({ path: zod.string() })),
  [IPC.captionsState]: invoke(SourceProjectIdSchema, CaptionsStateSchema),
  [IPC.captionsEstimate]: invoke(
    SourceProjectIdSchema.extend({
      clipId: zod.string().min(1),
      platform: CaptionPlatformSchema.optional()
    }),
    CaptionsEstimateSchema
  ),
  [IPC.captionsGenerate]: invoke(
    SourceProjectIdSchema.extend({
      clipId: zod.string().min(1),
      platform: CaptionPlatformSchema.optional(),
      allowOverBudget: zod.boolean().optional()
    }),
    zod.object({ jobId: zod.string(), clipId: zod.string() })
  ),
  [IPC.captionsGenerateBatch]: invoke(
    SourceProjectIdSchema.extend({
      clipIds: zod.array(zod.string().min(1)).min(1),
      allowOverBudget: zod.boolean().optional()
    }),
    zod.object({ jobId: zod.string() })
  ),
  [IPC.captionsSave]: invoke(
    SourceProjectIdSchema.extend({
      clipId: zod.string().min(1),
      current: CaptionsPlatformsSchema
    }),
    CaptionsRecordSchema
  ),
  [IPC.captionsRestore]: invoke(
    SourceProjectIdSchema.extend({
      clipId: zod.string().min(1),
      index: zod.number().int().nonnegative()
    }),
    CaptionsRecordSchema
  ),
  [IPC.studioOpenOutput]: invoke(
    SourceProjectIdSchema,
    zod.object({ opened: zod.boolean(), path: zod.string() })
  ),
  [IPC.studioOpenExport]: invoke(
    SourceProjectIdSchema.extend({
      clipId: zod.string().min(1),
      reveal: zod.boolean().optional()
    }),
    zod.object({ opened: zod.boolean(), path: zod.string() })
  ),
  [IPC.clipsEvent]: { kind: 'event' as const, payload: ClipsStreamEventSchema },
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
export type {
  ClipsEstimate,
  ClipsMetaFile,
  ClipsMetaItem,
  ClipsRun,
  ClipsRunSummary,
  ClipsState,
  ClipsStreamEvent,
  ClipContract,
  KeyTestResult,
  OpenRouterModelInfo,
  OpenRouterModels,
  PromptBucket,
  PromptFile,
  PromptLibrary,
  PromptSummary
} from './clips/schema'
export type {
  CaptionPreset,
  CaptionStyle,
  ClipEdits,
  ClipEditsPatch,
  CutInfo,
  StudioClip,
  StudioCutResult,
  StudioState,
  WatermarkConfig,
  WatermarkProfile,
  ExportRecord,
  ExportStartResult,
  FormatConfig,
  Aspect,
  Framing,
  WatermarkPosition
} from './schemas/studio'
export type {
  CaptionsState,
  CaptionsRecord,
  CaptionsOptions,
  CaptionsEstimate,
  CaptionsPlatforms,
  CaptionPlatform
} from './captions/schema'
export type { StepId, StepState, StepStatus } from './project-steps'
