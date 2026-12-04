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

export const DEFAULT_CAPTION_PRESET_ID = 'bold-pop'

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
  updatedAt: z.string()
})

export type ClipEdits = z.infer<typeof ClipEditsSchema>
export type ClipTrim = z.infer<typeof ClipTrimSchema>

export const ClipEditsPatchSchema = z.object({
  presetId: z.string().min(1).optional(),
  styleOverrides: CaptionStylePatchSchema.optional(),
  textOverrides: z.record(z.string(), z.string()).optional(),
  trim: ClipTrimSchema.nullable().optional()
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
  thumbnailPath: z.string().nullable()
})

export type StudioClip = z.infer<typeof StudioClipSchema>

export const StudioStateSchema = z.object({
  clips: z.array(StudioClipSchema),
  edits: z.record(z.string(), ClipEditsSchema),
  presets: z.array(CaptionPresetSchema),
  defaultPresetId: z.string(),
  paddingSec: z.number().nonnegative()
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
  cutStartMs: z.number().int().nonnegative(),
  clipStartMs: z.number().int().nonnegative(),
  clipEndMs: z.number().int().nonnegative(),
  words: z.array(WordSchema),
  caption: CaptionStyleSchema,
  captionOverrides: CaptionOverridesSchema,
  watermark: z.null(),
  aspect: z.literal('source'),
  framing: z.literal('crop-center')
})

export type ClipCompositionProps = z.infer<typeof ClipCompositionPropsSchema>

export function mergeCaptionStyle(
  style: CaptionStyle,
  patch: CaptionStylePatch | null | undefined
): CaptionStyle {
  return patch ? { ...style, ...patch } : style
}
