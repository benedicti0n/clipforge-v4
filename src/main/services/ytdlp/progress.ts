export interface YtDlpProgress {
  percent: number | null
  downloadedBytes: number | null
  totalBytes: number | null
  speedBps: number | null
  etaSeconds: number | null
}

const TEMPLATE_PREFIXES = ['download:clipforge:', 'clipforge:']

function numeric(value: string | undefined): number | null {
  if (!value) return null
  const clean = value.trim()
  if (!clean || clean === 'NA' || clean === 'N/A') return null
  const parsed = Number(clean)
  return Number.isFinite(parsed) ? parsed : null
}

function parseEta(value: string | undefined): number | null {
  if (!value) return null
  const clean = value.trim()
  if (!clean || clean === 'NA' || clean === 'N/A') return null
  if (/^\d+$/.test(clean)) return Number(clean)
  const parts = clean.split(':').map((part) => Number(part))
  if (parts.some((part) => !Number.isFinite(part))) return null
  if (parts.length === 3) return parts[0]! * 3600 + parts[1]! * 60 + parts[2]!
  if (parts.length === 2) return parts[0]! * 60 + parts[1]!
  return null
}

function unitBytes(value: string, unit: string): number {
  const multipliers: Record<string, number> = {
    B: 1,
    KB: 1000,
    MB: 1000 ** 2,
    GB: 1000 ** 3,
    TB: 1000 ** 4,
    KIB: 1024,
    MIB: 1024 ** 2,
    GIB: 1024 ** 3,
    TIB: 1024 ** 4
  }
  return Number(value) * (multipliers[unit.toUpperCase()] ?? 1)
}

/**
 * Parses our machine-readable --progress-template line, with a fallback for yt-dlp's
 * normal `[download]` output if the template is unavailable.
 */
export function parseYtDlpProgress(line: string): YtDlpProgress | null {
  const trimmed = line.trim()

  const prefix = TEMPLATE_PREFIXES.find((candidate) => trimmed.startsWith(candidate))
  if (prefix) {
    const fields = trimmed.slice(prefix.length).split('|')
    if (fields.length < 6) return null
    const [percentRaw, downloadedRaw, totalRaw, estimateRaw, speedRaw, etaRaw] = fields
    const downloadedBytes = numeric(downloadedRaw)
    const totalBytes = numeric(totalRaw) ?? numeric(estimateRaw)
    let percent = numeric(percentRaw)
    if (percent === null && downloadedBytes !== null && totalBytes) {
      percent = (downloadedBytes / totalBytes) * 100
    }
    if (percent === null && downloadedBytes === null) return null
    return {
      percent: percent === null ? null : Math.min(100, Math.max(0, percent)),
      downloadedBytes,
      totalBytes,
      speedBps: numeric(speedRaw),
      etaSeconds: parseEta(etaRaw)
    }
  }

  const fallback =
    /^\[download\]\s+([\d.]+)%(?:\s+of\s+~?\s*([\d.]+)\s*([KMGTP]?i?B))?(?:\s+at\s+([\d.]+)\s*([KMGTP]?i?B)\/s)?(?:\s+ETA\s+(\S+))?/i.exec(
      trimmed
    )
  if (!fallback) return null
  const percent = Number(fallback[1])
  if (!Number.isFinite(percent)) return null
  return {
    percent,
    downloadedBytes: null,
    totalBytes: fallback[2] && fallback[3] ? unitBytes(fallback[2], fallback[3]) : null,
    speedBps: fallback[4] && fallback[5] ? unitBytes(fallback[4], fallback[5]) : null,
    etaSeconds: parseEta(fallback[6])
  }
}

export function formatEta(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds) || seconds < 0) return '—'
  const total = Math.round(seconds)
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const secs = total % 60
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
    : `${minutes}:${String(secs).padStart(2, '0')}`
}

export function formatSpeed(bytesPerSecond: number | null): string {
  if (bytesPerSecond === null || !Number.isFinite(bytesPerSecond) || bytesPerSecond <= 0) return '—'
  if (bytesPerSecond >= 1024 ** 2) return `${(bytesPerSecond / 1024 ** 2).toFixed(1)} MB/s`
  if (bytesPerSecond >= 1024) return `${(bytesPerSecond / 1024).toFixed(0)} KB/s`
  return `${Math.round(bytesPerSecond)} B/s`
}
