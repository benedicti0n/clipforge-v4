import type { IpcResult } from '@shared/ipc-contract'

/** Error thrown by call() with the main-process IPC error code preserved. */
export class ApiError extends Error {
  readonly code: string

  constructor(code: string, message: string) {
    super(message)
    this.name = 'ApiError'
    this.code = code
  }
}

/** Unwrap the raw IPC envelope returned by window.api. */
export async function call<T>(pending: Promise<IpcResult<T>>): Promise<T> {
  const result = await pending
  if (!result || typeof result !== 'object' || !('ok' in result)) {
    throw new ApiError('BAD_RESPONSE', 'The main process returned an invalid IPC response')
  }
  if (!result.ok) {
    throw new ApiError(result.error.code, result.error.message)
  }
  return result.data
}
