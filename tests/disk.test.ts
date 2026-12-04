import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { AppError } from '@shared/errors'
import { DISK_MARGIN_BYTES, ensureFreeSpace, formatBytes, freeBytes } from '@main/services/disk'

let directory: string

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'clipforge-disk-'))
})

afterEach(async () => {
  await rm(directory, { recursive: true, force: true })
})

describe('formatBytes', () => {
  it('formats GB and MB with useful precision', () => {
    expect(formatBytes(1.7 * 1024 ** 3)).toBe('1.7 GB')
    expect(formatBytes(512 * 1024 ** 2)).toBe('512 MB')
    expect(formatBytes(0)).toBe('0 B')
  })
})

describe('freeBytes', () => {
  it('reads a positive number from a real directory', async () => {
    expect(await freeBytes(directory)).toBeGreaterThan(0)
  })
})

describe('ensureFreeSpace', () => {
  it('passes when needed + margin fits', async () => {
    await expect(
      ensureFreeSpace(directory, 2 * 1024 ** 3, DISK_MARGIN_BYTES, {
        freeBytesFn: async () => 4 * 1024 ** 3
      })
    ).resolves.toBeUndefined()
  })

  it('throws DISK_FULL with a human message when it does not fit', async () => {
    const error = await ensureFreeSpace(directory, 2 * 1024 ** 3, DISK_MARGIN_BYTES, {
      freeBytesFn: async () => 2.5 * 1024 ** 3,
      volumeName: 'Macintosh HD'
    }).catch((reason: unknown) => reason)

    expect(error).toBeInstanceOf(AppError)
    expect(error).toMatchObject({ code: 'DISK_FULL' })
    expect((error as Error).message).toBe('Need 3.0 GB free, only 2.5 GB available on Macintosh HD')
  })

  it('rejects invalid requirements', async () => {
    await expect(ensureFreeSpace(directory, -1)).rejects.toMatchObject({ code: 'INVALID_SIZE' })
    await expect(ensureFreeSpace(directory, Number.NaN)).rejects.toMatchObject({
      code: 'INVALID_SIZE'
    })
  })
})
