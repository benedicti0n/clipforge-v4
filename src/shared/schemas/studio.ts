import { z } from 'zod'
import { ClipContractSchema } from '../clips/schema'
import { WordSchema } from './transcription'

export const CAPTION_ANIMATIONS = ['none', 'pop', 'karaoke', 'bounce', 'fade', 'box'] as const
export const CaptionAnimationSchema = z.enum(CAPTION_ANIMATIONS)
export type CaptionAnimation = z.infer<typeof CaptionAnimationSchema>

export const CAPTION_POSITIONS = ['top', 'middle', 'bottom'] as const
export const CaptionPositionSchema = z.enum(CAPTION_POSITIONS)
export type CaptionPosition = z.infer<typeof CaptionPositionSchema>

export const CAPTION_TRANSFORMS = ['none', 'uppercase', 'lowercase'] as const
export const CaptionTextTransformSchema = z.enum(CAPTION_TRANSFORMS)
export type CaptionTextTransform = z.infer<typeof CaptionTextTransformSchema>

export const CaptionShadowSchema = z.object({
  color: z.string(),
  blur: z.number().nonnegative(),
  offsetX: z.number(),
  offsetY: z.number()
})

export const CaptionBackgroundSchema = z.object({
  color: z.string(),
  opacity: z.number().min(0).max(1),
  radius: z.number().nonnegative(),
  paddingX: z.number().nonnegative(),
  paddingY: z.number().nonnegative()
})

export const CaptionStyleSchema = z.object({
  fontFamily: z.string().min(1),
  fontSize: z.number().min(1).max(30),
  fontWeight: z.number().int().min(100).max(900),
  textColor: z.string(),
  activeColor: z.string(),
  strokeColor: z.string(),
  strokeWidth: z.number().min(0).max(30),
  shadow: CaptionShadowSchema.nullable(),
  background: CaptionBackgroundSchema.nullable(),
  textTransform: CaptionTextTransformSchema,
  position: CaptionPositionSchema,
  offsetPercent: z.number().min(0).max(100),
  maxWordsPerPage: z.number().int().min(1).max(15),
  combineMs: z.number().int().min(200).max(5_000),
  animation: CaptionAnimationSchema
})

export type CaptionStyle = z.infer<typeof CaptionStyleSchema>
export const CaptionStylePatchSchema = CaptionStyleSchema.partial()
export type CaptionStylePatch = z.infer<typeof CaptionStylePatchSchema>

export const CaptionPresetSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  builtin: z.boolean(),
  style: CaptionStyleSchema
})

export type CaptionPreset = z.infer<typeof CaptionPresetSchema>

export const CaptionPresetInputSchema = z.object({
  id: z.string().min(1).nullable().optional(),
  name: z.string().min(1).max(80),
  style: CaptionStyleSchema
})

export type CaptionPresetInput = z.infer<typeof CaptionPresetInputSchema>

export const DEFAULT_CAPTION_PRESET_ID = 'default'

export const CLIP_CUT_STATES = ['ready', 'missing', 'stale', 'error'] as const
export const ClipCutStateSchema = z.enum(CLIP_CUT_STATES)
export type ClipCutState = z.infer<typeof ClipCutStateSchema>

export const CutInfoSchema = z.object({
  clipId: z.string(),
  path: z.string(),
  thumbnailPath: z.string().nullable(),
  cutStartMs: z.number().int().nonnegative(),
  cutEndMs: z.number().int().nonnegative(),
  paddingSec: z.number().nonnegative(),
  codec: z.string(),
  sizeBytes: z.number().int().nonnegative(),
  mode: z.enum(['copy', 'reencode']),
  hash: z.string(),
  createdAt: z.string()
})

export type CutInfo = z.infer<typeof CutInfoSchema>

export const CutsFileSchema = z.object({
  clips: z.record(z.string(), CutInfoSchema),
  errors: z.record(z.string(), z.string()),
  updatedAt: z.string()
})

export type CutsFile = z.infer<typeof CutsFileSchema>

export const WATERMARK_POSITIONS = [
  'top-left',
  'top-center',
  'top-right',
  'middle-left',
  'center',
  'middle-right',
  'bottom-left',
  'bottom-center',
  'bottom-right'
] as const
export const WatermarkPositionSchema = z.enum(WATERMARK_POSITIONS)
export type WatermarkPosition = z.infer<typeof WatermarkPositionSchema>

export const WatermarkConfigSchema = z.object({
  type: z.enum(['none', 'image', 'text']),
  imagePath: z.string().nullable(),
  text: z.string(),
  fontFamily: z.string(),
  fontWeight: z.number().int().min(100).max(900),
  color: z.string(),
  strokeColor: z.string(),
  strokeEnabled: z.boolean().optional(),
  strokeWidth: z.number().min(0).max(20),
  shadow: CaptionShadowSchema.nullable(),
  position: WatermarkPositionSchema,
  marginPercent: z.number().min(0).max(20),
  sizePercent: z.number().min(1).max(100),
  opacity: z.number().min(0).max(1)
})

export type WatermarkConfig = z.infer<typeof WatermarkConfigSchema>

export const WatermarkProfileSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(80),
  config: WatermarkConfigSchema
})

export type WatermarkProfile = z.infer<typeof WatermarkProfileSchema>

export const WatermarkProfilesFileSchema = z.object({
  profiles: z.array(WatermarkProfileSchema),
  updatedAt: z.string()
})

export const ASPECTS = ['source', '16:9', '9:16', '1:1', '4:5'] as const
export const AspectSchema = z.enum(ASPECTS)
export type Aspect = z.infer<typeof AspectSchema>

export const FRAMINGS = ['crop-center', 'fit-blur', 'fit-black'] as const
export const FramingSchema = z.enum(FRAMINGS)
export type Framing = z.infer<typeof FramingSchema>

export const FormatConfigSchema = z.object({
  aspect: AspectSchema,
  framing: FramingSchema,
  panX: z.number().min(0).max(100),
  panY: z.number().min(0).max(100),
  matchSource: z.boolean()
})

export type FormatConfig = z.infer<typeof FormatConfigSchema>

export const DEFAULT_FORMAT: FormatConfig = {
  aspect: 'source',
  framing: 'crop-center',
  panX: 50,
  panY: 50,
  matchSource: false
}

export const ExportRecordSchema = z.object({
  clipId: z.string(),
  file: z.string(),
  sizeBytes: z.number().int().nonnegative(),
  durationMs: z.number().int().nonnegative(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  aspect: AspectSchema,
  framing: FramingSchema,
  presetId: z.string(),
  watermarkProfileId: z.string().nullable(),
  watermarkName: z.string().nullable(),
  encoder: z.string(),
  renderMs: z.number().int().nonnegative(),
  createdAt: z.string(),
  hash: z.string(),
  captionsPath: z.string().nullable().optional()
})

export type ExportRecord = z.infer<typeof ExportRecordSchema>

export const ExportManifestSchema = z.object({
  exports: z.array(ExportRecordSchema)
})

export const ExportStartResultSchema = z.object({
  jobId: z.string(),
  clipId: z.string()
})

export type ExportStartResult = z.infer<typeof ExportStartResultSchema>

export const ClipTrimSchema = z.object({
  startMs: z.number().int().nonnegative(),
  endMs: z.number().int().nonnegative()
})

export const ClipEditsSchema = z.object({
  clipId: z.string(),
  presetId: z.string(),
  styleOverrides: CaptionStylePatchSchema,
  textOverrides: z.record(z.string(), z.string()),
  trim: ClipTrimSchema.nullable(),
  format: FormatConfigSchema.default(DEFAULT_FORMAT),
  watermark: WatermarkConfigSchema.nullable().default(null),
  watermarkProfileId: z.string().nullable().default(null),
  watermarkEnabled: z.boolean().default(true),
  updatedAt: z.string()
})

export type ClipEdits = z.infer<typeof ClipEditsSchema>
export type ClipTrim = z.infer<typeof ClipTrimSchema>

export const ClipEditsPatchSchema = z.object({
  presetId: z.string().min(1).optional(),
  styleOverrides: CaptionStylePatchSchema.optional(),
  textOverrides: z.record(z.string(), z.string()).optional(),
  trim: ClipTrimSchema.nullable().optional(),
  format: FormatConfigSchema.optional(),
  watermark: WatermarkConfigSchema.nullable().optional(),
  watermarkProfileId: z.string().nullable().optional(),
  watermarkEnabled: z.boolean().optional()
})

export type ClipEditsPatch = z.infer<typeof ClipEditsPatchSchema>

export const CaptionOverridesSchema = z.object({
  style: CaptionStylePatchSchema,
  text: z.record(z.string(), z.string())
})

export type CaptionOverrides = z.infer<typeof CaptionOverridesSchema>

export const StudioWordSchema = WordSchema.extend({
  index: z.number().int().nonnegative()
})

export type StudioWord = z.infer<typeof StudioWordSchema>

export const StudioClipSchema = z.object({
  id: z.string(),
  index: z.number().int().nonnegative(),
  selected: z.boolean(),
  clip: ClipContractSchema,
  words: z.array(StudioWordSchema),
  cut: CutInfoSchema.nullable(),
  cutState: ClipCutStateSchema,
  cutError: z.string().nullable(),
  thumbnailPath: z.string().nullable(),
  exportRecord: ExportRecordSchema.nullable(),
  exportStale: z.boolean()
})

export type StudioClip = z.infer<typeof StudioClipSchema>

export const StudioStateSchema = z.object({
  clips: z.array(StudioClipSchema),
  edits: z.record(z.string(), ClipEditsSchema),
  presets: z.array(CaptionPresetSchema),
  defaultPresetId: z.string(),
  paddingSec: z.number().nonnegative(),
  watermarkProfiles: z.array(WatermarkProfileSchema),
  defaultWatermarkProfileId: z.string().nullable(),
  exports: z.array(ExportRecordSchema)
})

export type StudioState = z.infer<typeof StudioStateSchema>

export const StudioCutResultSchema = z.object({
  jobId: z.string().nullable()
})

export type StudioCutResult = z.infer<typeof StudioCutResultSchema>

export const CLIP_COMPOSITION_ID = 'ClipComposition'

export const ClipCompositionPropsSchema = z.object({
  videoSrc: z.string(),
  fps: z.number().positive(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  sourceWidth: z.number().int().positive(),
  sourceHeight: z.number().int().positive(),
  cutStartMs: z.number().int().nonnegative(),
  clipStartMs: z.number().int().nonnegative(),
  clipEndMs: z.number().int().nonnegative(),
  words: z.array(WordSchema),
  caption: CaptionStyleSchema,
  captionOverrides: CaptionOverridesSchema,
  watermark: WatermarkConfigSchema.nullable(),
  format: FormatConfigSchema
})

export type ClipCompositionProps = z.infer<typeof ClipCompositionPropsSchema>

export function mergeCaptionStyle(
  style: CaptionStyle,
  patch: CaptionStylePatch | null | undefined
): CaptionStyle {
  return patch ? { ...style, ...patch } : style
}
