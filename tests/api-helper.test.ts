import { describe, expect, it } from 'vitest'
import { ApiError, call } from '@renderer/lib/api'
import type { IpcResult } from '@shared/ipc-contract'

describe('call() IPC helper', () => {
  it('returns data from a successful envelope', async () => {
    await expect(call(Promise.resolve({ ok: true, data: { name: 'ClipForge' } }))).resolves.toEqual(
      {
        name: 'ClipForge'
      }
    )
  })

  it('throws ApiError with the main-process code and message', async () => {
    const envelope: IpcResult<never> = {
      ok: false,
      error: { code: 'DISK_FULL', message: 'Need 3.2 GB free' }
    }
    const error = await call(Promise.resolve(envelope)).catch((reason: unknown) => reason)
    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({ code: 'DISK_FULL', message: 'Need 3.2 GB free' })
  })

  it('rejects a malformed response', async () => {
    const malformed = Promise.resolve({ nope: true } as unknown as IpcResult<string>)
    await expect(call(malformed)).rejects.toMatchObject({ code: 'BAD_RESPONSE' })
  })
})
