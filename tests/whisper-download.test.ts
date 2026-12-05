import { describe, expect, it } from 'vitest'
import {
  downloadFraction,
  downloadStatus,
  megabytes,
  verifiedModelSize
} from '@shared/whisper-download'

describe('whisper download progress', () => {
  it('converts bytes to a clamped fraction', () => {
    expect(downloadFraction(50, 100)).toBe(0.5)
    expect(downloadFraction(150, 100)).toBe(1)
    expect(downloadFraction(-5, 100)).toBe(0)
    expect(downloadFraction(10, 0)).toBe(0)
  })

  it('formats MB and speed for the job log', () => {
    expect(megabytes(147_951_465)).toBe('141.1')
    expect(downloadStatus(10 * 1024 ** 2, 142 * 1024 ** 2, 5 * 1024 ** 2)).toBe(
      'Downloaded 10.0 MB of 142.0 MB · 5.0 MB/s'
    )
    expect(downloadStatus(1024 ** 2, 0, null)).toBe('Downloaded 1.0 MB of unknown size')
  })

  it('verifies the model file size before reporting 100%', () => {
    expect(verifiedModelSize(147_951_465, 147_951_465)).toBe(true)
    expect(verifiedModelSize(140_000_000, 147_951_465)).toBe(false)
    expect(verifiedModelSize(0, 147_951_465)).toBe(false)
    expect(verifiedModelSize(1_000, 0)).toBe(true)
  })
})
