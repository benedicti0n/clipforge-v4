import { constants, createReadStream, createWriteStream } from 'node:fs'
import { copyFile, stat } from 'node:fs/promises'
import { Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { AppError } from '@shared/errors'
import type { UploadMode } from '@shared/schemas/settings'
import { DISK_MARGIN_BYTES, formatBytes } from '../disk'
export type UploadStrategy = { mode: 'copy' } | { mode: 'reference'; reason: string }

/**
 * Decides the fallback after an APFS clone was not possible. A streamed copy is used
 * only when the file plus the safety margin fits; otherwise the unattended rule is to
 * reference the original in place.
 */
export function decideUploadStrategy(options: {
  requestedMode: UploadMode
  freeBytes: number
  neededBytes: number
  marginBytes?: number
}): UploadStrategy {
  if (options.requestedMode === 'reference') {
    return { mode: 'reference', reason: 'Reference mode is selected in Settings.' }
  }
  const margin = options.marginBytes ?? DISK_MARGIN_BYTES
  const required = options.neededBytes + margin
  if (options.freeBytes < required) {
    return {
      mode: 'reference',
      reason: `Need ${formatBytes(required)} free, only ${formatBytes(
        options.freeBytes
      )} available. Referencing the original instead of copying.`
    }
  }
  return { mode: 'copy' }
}

/**
 * Attempts an APFS clone via Node's COPYFILE_FICLONE flag. Node's *_FORCE variant is
 * not implemented on macOS (ENOSYS), so callers check the source/destination volume
 * first and only treat a same-volume copy as a clone.
 */
export async function tryCloneFile(source: string, destination: string): Promise<void> {
  await copyFile(source, destination, constants.COPYFILE_FICLONE)
}

/** APFS clones only work when source and destination are on the same volume. */
export async function sameVolume(source: string, destinationDir: string): Promise<boolean> {
  try {
    const [sourceInfo, destinationInfo] = await Promise.all([stat(source), stat(destinationDir)])
    return sourceInfo.dev === destinationInfo.dev
  } catch {
    return false
  }
}

export async function streamedCopy(options: {
  source: string
  destination: string
  sizeBytes: number
  signal: AbortSignal
  onProgress: (progress: number) => void
}): Promise<void> {
  let copied = 0
  const counter = new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      if (options.signal.aborted) {
        callback(new Error('Job cancelled'))
        return
      }
      copied += chunk.length
      options.onProgress(Math.min(1, copied / Math.max(1, options.sizeBytes)))
      callback(null, chunk)
    }
  })

  await pipeline(
    createReadStream(options.source),
    counter,
    createWriteStream(options.destination),
    { signal: options.signal }
  )

  const copiedInfo = await stat(options.destination)
  if (options.sizeBytes > 0 && copiedInfo.size !== options.sizeBytes) {
    throw new AppError('COPY_INCOMPLETE', `Copied ${copiedInfo.size} of ${options.sizeBytes} bytes`)
  }
}
