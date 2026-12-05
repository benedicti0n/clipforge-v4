import { CaptionPresetSchema, type CaptionPreset } from '@shared/schemas/studio'

export const CURATED_FONT_FAMILIES = [
  'Montserrat',
  'Poppins',
  'Inter',
  'Archivo Black',
  'DM Sans',
  'Anton',
  'Bebas Neue',
  'Oswald',
  'Roboto',
  'Lato',
  'Nunito',
  'Space Grotesk'
] as const

export type CuratedFontFamily = (typeof CURATED_FONT_FAMILIES)[number]

const builtins = [
  {
    id: 'default',
    name: 'Default (Poppins)',
    builtin: true,
    style: {
      fontFamily: 'Poppins',
      fontSize: 7,
      fontWeight: 800,
      textColor: '#FFFFFF',
      activeColor: '#FFD400',
      strokeColor: '#000000',
      strokeWidth: 0,
      shadow: { color: 'rgba(0,0,0,0.5)', blur: 8, offsetX: 0, offsetY: 4 },
      background: null,
      textTransform: 'none',
      position: 'bottom',
      offsetPercent: 18,
      maxWordsPerPage: 4,
      combineMs: 1200,
      animation: 'pop'
    }
  },
  {
    id: 'bold-pop',
    name: 'Bold Pop',
    builtin: true,
    style: {
      fontFamily: 'Montserrat',
      fontSize: 9,
      fontWeight: 900,
      textColor: '#FFFFFF',
      activeColor: '#FFD400',
      strokeColor: '#000000',
      strokeWidth: 6,
      shadow: { color: 'rgba(0,0,0,0.5)', blur: 8, offsetX: 0, offsetY: 4 },
      background: null,
      textTransform: 'none',
      position: 'bottom',
      offsetPercent: 18,
      maxWordsPerPage: 4,
      combineMs: 1200,
      animation: 'pop'
    }
  },
  {
    id: 'karaoke-yellow',
    name: 'Karaoke Yellow',
    builtin: true,
    style: {
      fontFamily: 'Poppins',
      fontSize: 8.5,
      fontWeight: 800,
      textColor: '#FFFFFF',
      activeColor: '#FFD400',
      strokeColor: '#000000',
      strokeWidth: 5,
      shadow: null,
      background: null,
      textTransform: 'none',
      position: 'bottom',
      offsetPercent: 20,
      maxWordsPerPage: 6,
      combineMs: 1400,
      animation: 'karaoke'
    }
  },
  {
    id: 'clean-subtitle',
    name: 'Clean Subtitle',
    builtin: true,
    style: {
      fontFamily: 'Inter',
      fontSize: 6.5,
      fontWeight: 600,
      textColor: '#FFFFFF',
      activeColor: '#FFFFFF',
      strokeColor: '#000000',
      strokeWidth: 0,
      shadow: null,
      background: { color: '#000000', opacity: 0.7, radius: 12, paddingX: 28, paddingY: 14 },
      textTransform: 'none',
      position: 'bottom',
      offsetPercent: 8,
      maxWordsPerPage: 12,
      combineMs: 1800,
      animation: 'none'
    }
  },
  {
    id: 'boxed',
    name: 'Boxed',
    builtin: true,
    style: {
      fontFamily: 'Archivo Black',
      fontSize: 8,
      fontWeight: 900,
      textColor: '#FFFFFF',
      activeColor: '#7C7FF2',
      strokeColor: '#000000',
      strokeWidth: 0,
      shadow: null,
      background: null,
      textTransform: 'uppercase',
      position: 'middle',
      offsetPercent: 60,
      maxWordsPerPage: 3,
      combineMs: 1000,
      animation: 'box'
    }
  },
  {
    id: 'minimal-lowercase',
    name: 'Minimal Lowercase',
    builtin: true,
    style: {
      fontFamily: 'DM Sans',
      fontSize: 6,
      fontWeight: 500,
      textColor: '#FFFFFF',
      activeColor: '#FFFFFF',
      strokeColor: '#000000',
      strokeWidth: 0,
      shadow: { color: 'rgba(0,0,0,0.65)', blur: 12, offsetX: 0, offsetY: 2 },
      background: null,
      textTransform: 'lowercase',
      position: 'bottom',
      offsetPercent: 12,
      maxWordsPerPage: 5,
      combineMs: 1600,
      animation: 'fade'
    }
  },
  {
    id: 'bold-impact',
    name: 'Bold Impact',
    builtin: true,
    style: {
      fontFamily: 'Anton',
      fontSize: 12,
      fontWeight: 900,
      textColor: '#FFFFFF',
      activeColor: '#3DDC84',
      strokeColor: '#000000',
      strokeWidth: 4,
      shadow: null,
      background: null,
      textTransform: 'uppercase',
      position: 'middle',
      offsetPercent: 50,
      maxWordsPerPage: 2,
      combineMs: 900,
      animation: 'bounce'
    }
  }
] as const

export const BUILTIN_CAPTION_PRESETS: CaptionPreset[] = builtins.map((preset) =>
  CaptionPresetSchema.parse(preset)
)

export function findBuiltinPreset(id: string): CaptionPreset | null {
  return BUILTIN_CAPTION_PRESETS.find((preset) => preset.id === id) ?? null
}
