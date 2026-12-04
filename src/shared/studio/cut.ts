export interface CutPlanInput {
  clipStartMs: number
  clipEndMs: number
  paddingSec: number
  sourceDurationMs: number
  fps: number
  keyframeTimesMs: number[]
}

export interface CutPlan {
  wantStartMs: number
  wantEndMs: number
  cutStartMs: number
  cutEndMs: number
  trimBeforeFrames: number
  durationMs: number
}

/** Parses `ffprobe -show_entries frame=pts_time -of csv=p=0` output into milliseconds. */
export function parseKeyframeTimes(output: string): number[] {
  const found = new Set<number>()
  for (const line of output.split(/\r?\n/)) {
    const candidate = line.split(',')[0]?.trim()
    if (!candidate) continue
    const seconds = Number(candidate)
    if (!Number.isFinite(seconds) || seconds < 0) continue
    found.add(Math.round(seconds * 1000))
  }
  return [...found].sort((a, b) => a - b)
}

/** Last keyframe at or before `wantStartMs`; falls back to the start of the file. */
export function pickCutStart(wantStartMs: number, keyframeTimesMs: number[]): number {
  let picked = 0
  for (const keyframe of keyframeTimesMs) {
    if (keyframe > wantStartMs) break
    picked = keyframe
  }
  return picked
}

export function planCut(input: CutPlanInput): CutPlan {
  const paddingMs = Math.max(0, Math.round(input.paddingSec * 1000))
  const wantStartMs = Math.max(0, Math.min(input.clipStartMs - paddingMs, input.sourceDurationMs))
  const wantEndMs = Math.max(
    wantStartMs,
    Math.min(input.clipEndMs + paddingMs, input.sourceDurationMs)
  )
  const cutStartMs = Math.min(wantStartMs, pickCutStart(wantStartMs, input.keyframeTimesMs))
  const cutEndMs = Math.max(cutStartMs, wantEndMs)
  const trimBeforeFrames = Math.max(
    0,
    Math.round(((input.clipStartMs - cutStartMs) / 1000) * input.fps)
  )
  return {
    wantStartMs,
    wantEndMs,
    cutStartMs,
    cutEndMs,
    trimBeforeFrames,
    durationMs: cutEndMs - cutStartMs
  }
}

/** Stable hash of the fields that invalidate a cut when clips.json or padding changes. */
export function cutHash(clipStartMs: number, clipEndMs: number, paddingSec: number): string {
  const source = `${clipStartMs}|${clipEndMs}|${paddingSec}`
  let hash = 0x811c9dc5
  for (let index = 0; index < source.length; index += 1) {
    hash ^= source.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193)
  }
  return (hash >>> 0).toString(16).padStart(8, '0')
}

export function isCutStale(
  cut: { hash: string; paddingSec: number } | null,
  clipStartMs: number,
  clipEndMs: number,
  paddingSec: number
): boolean {
  if (!cut) return true
  return cut.hash !== cutHash(clipStartMs, clipEndMs, cut.paddingSec ?? paddingSec)
}

/** Keeps a fine trim inside the cut and at least 500 ms long. */
export function clampTrim(
  startMs: number,
  endMs: number,
  cutStartMs: number,
  cutEndMs: number
): { startMs: number; endMs: number } {
  const minDuration = 500
  let start = Math.max(cutStartMs, Math.min(Math.round(startMs), cutEndMs))
  let end = Math.max(cutStartMs, Math.min(Math.round(endMs), cutEndMs))
  if (end - start < minDuration) {
    if (start + minDuration <= cutEndMs) end = start + minDuration
    else start = Math.max(cutStartMs, end - minDuration)
  }
  if (end <= start) {
    start = Math.max(cutStartMs, cutEndMs - minDuration)
    end = cutEndMs
  }
  return { startMs: start, endMs: end }
}
