import { describe, expect, it } from 'vitest'
import {
  CaptionPresetSchema,
  CaptionStyleSchema,
  DEFAULT_CAPTION_PRESET_ID
} from '@shared/schemas/studio'
import { BUILTIN_CAPTION_PRESETS, CURATED_FONT_FAMILIES, findBuiltinPreset } from '@video/presets'

describe('built-in caption presets', () => {
  it('ships seven valid presets with unique ids', () => {
    expect(BUILTIN_CAPTION_PRESETS).toHaveLength(7)
    expect(new Set(BUILTIN_CAPTION_PRESETS.map((preset) => preset.id)).size).toBe(7)
    for (const preset of BUILTIN_CAPTION_PRESETS) {
      expect(CaptionPresetSchema.safeParse(preset).success).toBe(true)
      expect(CaptionStyleSchema.safeParse(preset.style).success).toBe(true)
      expect(preset.builtin).toBe(true)
    }
  })

  it('has the expected preset names and defaults', () => {
    expect(BUILTIN_CAPTION_PRESETS.map((preset) => preset.name)).toEqual([
      'Default (Poppins)',
      'Bold Pop',
      'Karaoke Yellow',
      'Clean Subtitle',
      'Boxed',
      'Minimal Lowercase',
      'Bold Impact'
    ])
    expect(findBuiltinPreset(DEFAULT_CAPTION_PRESET_ID)?.name).toBe('Default (Poppins)')
    expect(findBuiltinPreset('nope')).toBeNull()
  })

  it('uses only curated font families and valid animations', () => {
    const fonts = new Set<string>(CURATED_FONT_FAMILIES)
    for (const preset of BUILTIN_CAPTION_PRESETS) {
      expect(fonts.has(preset.style.fontFamily)).toBe(true)
      expect(preset.style.maxWordsPerPage).toBeGreaterThan(0)
      expect(preset.style.combineMs).toBeGreaterThanOrEqual(200)
    }
    expect(new Set(CURATED_FONT_FAMILIES).size).toBe(12)
  })

  it('rejects a malformed preset', () => {
    expect(
      CaptionPresetSchema.safeParse({
        id: 'bad',
        name: 'Bad',
        builtin: false,
        style: { animation: 'explode' }
      }).success
    ).toBe(false)
  })
})
