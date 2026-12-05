export function clampPlayerFrame(frame: number, durationInFrames: number): number {
  const max = Math.max(0, Math.floor(durationInFrames) - 1)
  if (!Number.isFinite(frame)) return 0
  return Math.max(0, Math.min(max, Math.round(frame)))
}

export function frameToMs(frame: number, fps: number): number {
  return (Math.max(0, frame) / Math.max(1, fps)) * 1000
}

export function formatPlayerClock(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000))
  const minutes = Math.floor(total / 60)
  const seconds = total % 60
  return `${minutes}:${String(seconds).padStart(2, '0')}`
}

export function captionFontPx(percent: number, width: number, height: number): number {
  return (percent / 100) * Math.min(width, height)
}
