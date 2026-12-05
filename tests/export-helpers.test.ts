import { describe, expect, it } from 'vitest'
import {
  bundleHash,
  exportStateHash,
  framingLayout,
  hashString,
  nextFileName,
  outputSizeFor,
  slugifyName,
  stableStringify,
  verifyExportProbe,
  watermarkLayout,
  exportClipRelativeFolder,
  captionFileName
} from '@shared/export'
import { DEFAULT_FORMAT, ExportManifestSchema } from '@shared/schemas/studio'
import { clampPlayerFrame, formatPlayerClock, frameToMs } from '@shared/studio/player'

describe('format output sizes', () => {
  it('maps aspects to output dimensions and caps the long side', () => {
    expect(outputSizeFor('source', 1280, 720)).toEqual({ width: 1280, height: 720 })
    expect(outputSizeFor('source', 3840, 2160)).toEqual({ width: 1920, height: 1080 })
    expect(outputSizeFor('16:9', 1280, 720)).toEqual({ width: 1920, height: 1080 })
    expect(outputSizeFor('9:16', 1280, 720)).toEqual({ width: 1080, height: 1920 })
    expect(outputSizeFor('1:1', 1280, 720)).toEqual({ width: 1080, height: 1080 })
    expect(outputSizeFor('4:5', 1280, 720)).toEqual({ width: 1080, height: 1350 })
  })

  it('uses the source long side when match-source is on', () => {
    expect(outputSizeFor('16:9', 1280, 720, true)).toEqual({ width: 1280, height: 720 })
    expect(outputSizeFor('9:16', 1280, 720, true)).toEqual({ width: 720, height: 1280 })
  })
})

describe('framing math', () => {
  it('computes cover/fit rectangles and horizontal pan', () => {
    const center = framingLayout(1280, 720, 1080, 1920, 50, 50)
    expect(center.cover.width).toBeCloseTo(3413.333, 2)
    expect(center.cover.height).toBeCloseTo(1920, 2)
    expect(center.cover.left).toBeCloseTo(-1166.667, 2)
    expect(center.cover.top).toBe(0)
    expect(center.fit.width).toBeCloseTo(1080, 2)
    expect(center.fit.height).toBeCloseTo(607.5, 2)
    expect(center.fit.top).toBeCloseTo(656.25, 2)
    const left = framingLayout(1280, 720, 1080, 1920, 0, 50)
    expect(left.cover.left).toBeCloseTo(0, 5)
    const right = framingLayout(1280, 720, 1080, 1920, 100, 50)
    expect(right.cover.left).toBeCloseTo(-2333.333, 2)
  })
})

describe('watermark layout', () => {
  const base = {
    marginPercent: 5,
    outputWidth: 1920,
    outputHeight: 1080,
    sizePercent: 10
  }
  it('positions all nine anchors with a short-side margin', () => {
    expect(watermarkLayout({ ...base, position: 'top-left', kind: 'text' })).toMatchObject({
      left: 54,
      top: 54,
      fontSize: 108
    })
    expect(watermarkLayout({ ...base, position: 'center', kind: 'text' })).toMatchObject({
      left: '50%',
      top: '50%',
      transform: 'translate(-50%, -50%)',
      fontSize: 108
    })
    expect(watermarkLayout({ ...base, position: 'bottom-right', kind: 'image' })).toMatchObject({
      right: 54,
      bottom: 54,
      width: 192
    })
    expect(watermarkLayout({ ...base, position: 'top-center', kind: 'image' })).toMatchObject({
      left: '50%',
      top: 54,
      transform: 'translate(-50%, 0)'
    })
  })
})

describe('naming and hashes', () => {
  it('slugifies and resolves collisions', () => {
    expect(slugifyName('  Héllo, World!  ')).toBe('hello-world')
    expect(slugifyName('')).toBe('clip')
    const taken = new Set(['01-topic.mp4'])
    expect(nextFileName('01-topic', 'mp4', taken)).toBe('01-topic-2.mp4')
    taken.add('01-topic-2.mp4')
    expect(nextFileName('01-topic', 'mp4', taken)).toBe('01-topic-3.mp4')
  })

  it('normalizes stable JSON and hashes deterministically', () => {
    expect(stableStringify({ b: 1, a: [2, { d: 3, c: 4 }] })).toBe('{"a":[2,{"c":4,"d":3}],"b":1}')
    expect(hashString('abc')).toBe(hashString('abc'))
    expect(hashString('abc')).not.toBe(hashString('abd'))
  })

  it('builds the watermark/clip folder and caption file name', () => {
    expect(exportClipRelativeFolder('My Logo', 0, 'Why rockets are expensive')).toBe(
      'my-logo/01-why-rockets-are-expensive'
    )
    expect(exportClipRelativeFolder(null, 2, 'A topic')).toBe('no-watermark/03-a-topic')
    expect(captionFileName('/out/my-logo/01-topic/01-topic.mp4')).toBe(
      '/out/my-logo/01-topic/01-topic_caption.txt'
    )
  })

  it('changes the export hash when edits or format change', () => {
    const base = {
      clipId: 'clip-1',
      clipStartMs: 1_000,
      clipEndMs: 20_000,
      cutHash: 'abcd1234',
      presetId: 'bold-pop',
      presetStyle: { textColor: '#fff' },
      styleOverrides: {},
      textOverrides: {},
      trim: null,
      format: DEFAULT_FORMAT,
      watermark: null,
      fps: 30
    }
    expect(exportStateHash(base)).toBe(exportStateHash(base))
    expect(
      exportStateHash({
        ...base,
        format: { ...DEFAULT_FORMAT, aspect: '9:16', framing: 'fit-blur' }
      })
    ).not.toBe(exportStateHash(base))
    expect(exportStateHash({ ...base, textOverrides: { '0': 'Hi' } })).not.toBe(
      exportStateHash(base)
    )
    expect(exportStateHash({ ...base, trim: { startMs: 2_000, endMs: 20_000 } })).not.toBe(
      exportStateHash(base)
    )
    expect(
      exportStateHash({
        ...base,
        watermark: { type: 'text', text: 'ClipForge' },
        watermarkEnabled: true
      })
    ).not.toBe(
      exportStateHash({
        ...base,
        watermark: { type: 'text', text: 'ClipForge' },
        watermarkEnabled: false
      })
    )
  })

  it('bundle hash is order-independent and version-sensitive', () => {
    const entries = [
      { path: 'a.ts', content: 'one' },
      { path: 'b.ts', content: 'two' }
    ]
    expect(bundleHash(entries)).toBe(bundleHash([...entries].reverse()))
    expect(bundleHash(entries)).not.toBe(bundleHash([{ path: 'a.ts', content: 'one' }]))
    expect(bundleHash(entries, '1.0.0')).not.toBe(bundleHash(entries, '1.0.1'))
  })
})

describe('export manifest', () => {
  it('round-trips a verified export record', () => {
    const record = {
      clipId: 'clip-1',
      file: '/tmp/01.mp4',
      sizeBytes: 123,
      durationMs: 10_000,
      width: 1080,
      height: 1920,
      aspect: '9:16' as const,
      framing: 'crop-center' as const,
      presetId: 'bold-pop',
      watermarkProfileId: 'wm-1',
      watermarkName: 'Logo',
      encoder: 'videotoolbox',
      renderMs: 5_000,
      createdAt: new Date().toISOString(),
      hash: 'abcd1234'
    }
    expect(ExportManifestSchema.parse({ exports: [record] }).exports[0]).toEqual(record)
  })
})

describe('export verification and player helpers', () => {
  it('warns when codec, size or duration do not match', () => {
    const probe = {
      durationMs: 12_000,
      width: 1080,
      height: 1920,
      videoCodec: 'h264',
      audioCodec: 'aac'
    }
    expect(
      verifyExportProbe(probe, { durationMs: 12_000, width: 1080, height: 1920, fps: 30 })
    ).toEqual([])
    const warnings = verifyExportProbe(
      { ...probe, videoCodec: 'vp9', audioCodec: null, width: 1920 },
      { durationMs: 12_000, width: 1080, height: 1920, fps: 30 }
    )
    expect(warnings).toHaveLength(3)
  })

  it('clamps frames and formats the player clock', () => {
    expect(clampPlayerFrame(-5, 100)).toBe(0)
    expect(clampPlayerFrame(50, 100)).toBe(50)
    expect(clampPlayerFrame(500, 100)).toBe(99)
    expect(clampPlayerFrame(Number.NaN, 100)).toBe(0)
    expect(frameToMs(30, 30)).toBe(1_000)
    expect(formatPlayerClock(65_000)).toBe('1:05')
    expect(formatPlayerClock(0)).toBe('0:00')
  })
})
