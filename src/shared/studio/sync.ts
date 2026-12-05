const PLAYABLE = new Set(['h264', 'vp8', 'vp9', 'av1'])

/** Chromium can decode these codecs in the Studio Player and Remotion. */
export function chromiumPlayable(codec: string | null | undefined): boolean {
  return PLAYABLE.has((codec ?? '').toLowerCase())
}

export interface VideoSourceChoice {
  videoSrc: string
  cutStartMs: number
  fromSource: boolean
}

/**
 * Prefer the original source with a frame-accurate trim. Stream-copied cuts can
 * shift audio and video by different amounts, so they are only used when the
 * source codec is not playable; the cutter re-encodes that fallback from the
 * exact clip start so its offset is zero.
 */
export function chooseVideoSource(input: {
  sourceUrl: string | null
  sourceCodec: string | null
  cutUrl: string | null
  cutStartMs: number
  cutMode: 'copy' | 'reencode' | null
  clipStartMs: number
}): VideoSourceChoice {
  if (input.sourceUrl && chromiumPlayable(input.sourceCodec)) {
    return { videoSrc: input.sourceUrl, cutStartMs: 0, fromSource: true }
  }
  if (input.cutUrl && input.cutMode === 'reencode') {
    return { videoSrc: input.cutUrl, cutStartMs: input.clipStartMs, fromSource: false }
  }
  if (input.cutUrl && input.cutMode === 'copy') {
    return { videoSrc: input.cutUrl, cutStartMs: input.cutStartMs, fromSource: false }
  }
  throw new Error('No video source is available for this clip')
}

/** Frames to skip inside the chosen video before the clip's first frame. */
export function trimBeforeFrames(clipStartMs: number, cutStartMs: number, fps: number): number {
  return Math.max(0, Math.round(((clipStartMs - cutStartMs) / 1000) * fps))
}
