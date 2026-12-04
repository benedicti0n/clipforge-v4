import { statfs } from 'node:fs/promises'
import { AppError } from '@shared/errors'

export const DISK_MARGIN_BYTES = 1024 ** 3

const UNITS = ['B', 'KB', 'MB', 'GB', 'TB'] as const

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return 'unknown'
  let value = bytes
  let unit = 0
  while (value >= 1024 && unit < UNITS.length - 1) {
    value /= 1024
    unit += 1
  }
  const decimals = unit >= 3 ? 1 : 0
  return `${value.toFixed(decimals)} ${UNITS[unit]}`
}

/** Bytes available to the current user on the volume containing `path`. */
export async function freeBytes(path: string): Promise<number> {
  const stats = await statfs(path)
  return Number(stats.bavail) * Number(stats.bsize)
}

export interface EnsureFreeSpaceOptions {
  /** Injected in tests or when the caller already has a reading. */
  freeBytesFn?: (path: string) => Promise<number>
  volumeName?: string
}

/**
 * Ensures `neededBytes` plus a safety margin fits on the volume. Throws
 * AppError('DISK_FULL') with a readable message instead of letting a write fail halfway.
 */
export async function ensureFreeSpace(
  path: string,
  neededBytes: number,
  marginBytes = DISK_MARGIN_BYTES,
  options: EnsureFreeSpaceOptions = {}
): Promise<void> {
  if (!Number.isFinite(neededBytes) || neededBytes < 0) {
    throw new AppError('INVALID_SIZE', `Invalid space requirement: ${neededBytes}`)
  }
  if (!Number.isFinite(marginBytes) || marginBytes < 0) {
    throw new AppError('INVALID_SIZE', `Invalid disk margin: ${marginBytes}`)
  }

  const readFree = options.freeBytesFn ?? freeBytes
  const available = await readFree(path)
  const required = neededBytes + marginBytes

  if (available < required) {
    const volume = options.volumeName ?? 'this Mac'
    throw new AppError(
      'DISK_FULL',
      `Need ${formatBytes(required)} free, only ${formatBytes(available)} available on ${volume}`
    )
  }
}
