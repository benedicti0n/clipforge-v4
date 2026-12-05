import type { Aspect, ExportRecord, FormatConfig, WatermarkPosition } from './schemas/studio'

export const REMOTION_VERSION = '4.0.548'
export const MAX_LONG_SIDE = 1920

export interface OutputSize {
  width: number
  height: number
}

function even(value: number): number {
  return Math.max(2, Math.round(value / 2) * 2)
}

const ASPECT_RATIOS: Record<Exclude<Aspect, 'source'>, number> = {
  '16:9': 16 / 9,
  '9:16': 9 / 16,
  '1:1': 1,
  '4:5': 4 / 5
}

/** Output dimensions for an aspect; the long side is 1920 unless matching the source. */
export function outputSizeFor(
  aspect: Aspect,
  sourceWidth: number,
  sourceHeight: number,
  matchSource = false
): OutputSize {
  if (aspect === 'source') {
    const long = Math.max(sourceWidth, sourceHeight)
    const scale = long > MAX_LONG_SIDE ? MAX_LONG_SIDE / long : 1
    return {
      width: even(sourceWidth * scale),
      height: even(sourceHeight * scale)
    }
  }
  const ratio = ASPECT_RATIOS[aspect]
  const fixed: Record<Exclude<Aspect, 'source'>, OutputSize> = {
    '16:9': { width: 1920, height: 1080 },
    '9:16': { width: 1080, height: 1920 },
    '1:1': { width: 1080, height: 1080 },
    '4:5': { width: 1080, height: 1350 }
  }
  if (!matchSource) return fixed[aspect]
  const long = Math.min(MAX_LONG_SIDE, Math.max(sourceWidth, sourceHeight))
  if (ratio >= 1) {
    return { width: even(long), height: even(long / ratio) }
  }
  return { width: even(long * ratio), height: even(long) }
}

export interface FramingLayout {
  cover: { width: number; height: number; left: number; top: number }
  fit: { width: number; height: number; left: number; top: number }
}

/** Cover and fit rectangles for a source inside an output frame, including pan. */
export function framingLayout(
  sourceWidth: number,
  sourceHeight: number,
  outputWidth: number,
  outputHeight: number,
  panX: number,
  panY: number
): FramingLayout {
  const coverScale = Math.max(outputWidth / sourceWidth, outputHeight / sourceHeight)
  const coverWidth = sourceWidth * coverScale
  const coverHeight = sourceHeight * coverScale
  const fitScale = Math.min(outputWidth / sourceWidth, outputHeight / sourceHeight)
  const fitWidth = sourceWidth * fitScale
  const fitHeight = sourceHeight * fitScale
  const panXClamped = Math.max(0, Math.min(100, panX)) / 100
  const panYClamped = Math.max(0, Math.min(100, panY)) / 100
  return {
    cover: {
      width: coverWidth,
      height: coverHeight,
      left: (outputWidth - coverWidth) * panXClamped,
      top: (outputHeight - coverHeight) * panYClamped
    },
    fit: {
      width: fitWidth,
      height: fitHeight,
      left: (outputWidth - fitWidth) / 2,
      top: (outputHeight - fitHeight) / 2
    }
  }
}

export interface WatermarkLayout {
  left?: number | string
  right?: number
  top?: number | string
  bottom?: number
  transform?: string
  width?: number
  fontSize?: number
  maxWidth: number
}

export function watermarkLayout(input: {
  position: WatermarkPosition
  marginPercent: number
  outputWidth: number
  outputHeight: number
  sizePercent: number
  kind: 'image' | 'text'
}): WatermarkLayout {
  const margin =
    (Math.max(0, Math.min(20, input.marginPercent)) / 100) *
    Math.min(input.outputWidth, input.outputHeight)
  const horizontal = input.position.endsWith('left')
    ? 'left'
    : input.position === 'center' || input.position.endsWith('center')
      ? 'center'
      : 'right'
  const vertical = input.position.startsWith('top')
    ? 'top'
    : input.position.startsWith('bottom')
      ? 'bottom'
      : 'middle'

  const style: WatermarkLayout = {
    maxWidth: input.outputWidth - margin * 2
  }
  if (horizontal === 'left') style.left = margin
  else if (horizontal === 'right') style.right = margin
  else style.left = '50%'

  if (vertical === 'top') style.top = margin
  else if (vertical === 'bottom') style.bottom = margin
  else style.top = '50%'

  const translateX = horizontal === 'center' ? '-50%' : '0'
  const translateY = vertical === 'middle' ? '-50%' : '0'
  if (translateX !== '0' || translateY !== '0') {
    style.transform = `translate(${translateX}, ${translateY})`
  }
  if (input.kind === 'image') {
    style.width = (input.sizePercent / 100) * input.outputWidth
  } else {
    style.fontSize = (input.sizePercent / 100) * Math.min(input.outputWidth, input.outputHeight)
  }
  return style
}

export function exportBitrateFor(
  width: number,
  height: number,
  quality: 'standard' | 'high'
): number {
  const base =
    height <= 720 && width <= 1280
      ? 5_000_000
      : (width === 1920 && height === 1080) || (width === 1080 && height === 1920)
        ? 8_000_000
        : 6_000_000
  return Math.round(base * (quality === 'high' ? 1.5 : 1))
}

export function exportClipRelativeFolder(
  watermarkName: string | null,
  index: number,
  topic: string
): string {
  const profile = slugifyName(watermarkName ?? 'No watermark', 60)
  const base = `${String(index + 1).padStart(2, '0')}-${slugifyName(topic, 60)}`
  return `${profile}/${base}`
}

export function captionFileName(videoFileName: string): string {
  return videoFileName.replace(/\.mp4$/i, '_caption.txt')
}

export function slugifyName(value: string, maxLength = 60): string {
  const slug = value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, maxLength)
    .replace(/-+$/g, '')
  return slug || 'clip'
}

export function nextFileName(base: string, ext: string, taken: Set<string>): string {
  const cleanExt = ext.replace(/^\./, '')
  let candidate = `${base}.${cleanExt}`
  let index = 2
  while (taken.has(candidate.toLowerCase())) {
    candidate = `${base}-${index}.${cleanExt}`
    index += 1
  }
  return candidate
}

export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map((entry) => stableStringify(entry)).join(',')}]`
  const record = value as Record<string, unknown>
  return `{${Object.keys(record)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`)
    .join(',')}}`
}

export function hashString(value: string): string {
  let hash = 0x811c9dc5
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193)
  }
  return (hash >>> 0).toString(16).padStart(8, '0')
}

export interface ExportHashInput {
  clipId: string
  clipStartMs: number
  clipEndMs: number
  cutHash: string
  presetId: string
  presetStyle: unknown
  styleOverrides: unknown
  textOverrides: unknown
  trim: unknown
  format: FormatConfig
  watermark: unknown
  watermarkEnabled?: boolean
  words?: unknown
  fps: number
}

export function exportStateHash(input: ExportHashInput): string {
  return hashString(
    stableStringify({
      ...input,
      version: REMOTION_VERSION
    })
  )
}

export interface BundleEntry {
  path: string
  content: string
}

/** Cache key for the source tree. Paths are relative and sorted for stability. */
export function bundleHash(entries: BundleEntry[], version = REMOTION_VERSION): string {
  const normalized = [...entries]
    .map((entry) => ({ path: entry.path.replaceAll('\\', '/'), content: entry.content }))
    .sort((left, right) => left.path.localeCompare(right.path))
  return hashString(
    `${version}\n${normalized.map((entry) => `${entry.path}\n${entry.content}`).join('\n')}`
  )
}

export interface ExportProbe {
  durationMs: number
  width: number
  height: number
  videoCodec: string
  audioCodec: string | null
}

export function verifyExportProbe(
  probe: ExportProbe,
  expected: { durationMs: number; width: number; height: number; fps: number }
): string[] {
  const warnings: string[] = []
  if (probe.videoCodec !== 'h264')
    warnings.push(`Video codec is ${probe.videoCodec}, expected h264.`)
  if (probe.audioCodec !== 'aac')
    warnings.push(`Audio codec is ${probe.audioCodec ?? 'none'}, expected aac.`)
  if (probe.width !== expected.width || probe.height !== expected.height) {
    warnings.push(
      `Size ${probe.width}×${probe.height}, expected ${expected.width}×${expected.height}.`
    )
  }
  const frameMs = 1000 / Math.max(1, expected.fps)
  if (Math.abs(probe.durationMs - expected.durationMs) > frameMs + 1) {
    warnings.push(
      `Duration ${probe.durationMs} ms differs from trimmed ${expected.durationMs} ms by more than one frame.`
    )
  }
  return warnings
}

export function exportRecordKey(record: Pick<ExportRecord, 'clipId'>): string {
  return record.clipId
}
