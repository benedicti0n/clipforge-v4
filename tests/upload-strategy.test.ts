import { describe, expect, it } from 'vitest'
import { decideUploadStrategy } from '@main/services/source/upload'

const GB = 1024 ** 3

describe('decideUploadStrategy', () => {
  it('honours an explicit reference setting', () => {
    expect(
      decideUploadStrategy({ requestedMode: 'reference', freeBytes: 100 * GB, neededBytes: 1 })
    ).toMatchObject({ mode: 'reference' })
  })

  it('copies when the file and 1 GiB margin fit', () => {
    expect(
      decideUploadStrategy({
        requestedMode: 'copy',
        freeBytes: 3 * GB,
        neededBytes: 1 * GB,
        marginBytes: GB
      })
    ).toEqual({ mode: 'copy' })
  })

  it('falls back to reference when the streamed copy would not fit', () => {
    const strategy = decideUploadStrategy({
      requestedMode: 'copy',
      freeBytes: 1.7 * GB,
      neededBytes: 2 * GB,
      marginBytes: GB
    })
    expect(strategy.mode).toBe('reference')
    if (strategy.mode === 'reference') {
      expect(strategy.reason).toContain('Need 3.0 GB free')
      expect(strategy.reason).toContain('Referencing the original')
    }
  })
})
