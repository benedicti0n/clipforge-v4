const MB = 1024 ** 2

export function downloadFraction(downloadedBytes: number, totalBytes: number): number {
  if (!Number.isFinite(totalBytes) || totalBytes <= 0) return 0
  return Math.max(0, Math.min(1, downloadedBytes / totalBytes))
}

export function megabytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0.0'
  return (bytes / MB).toFixed(1)
}

export function downloadStatus(
  downloadedBytes: number,
  totalBytes: number,
  bytesPerSecond: number | null
): string {
  const total = totalBytes > 0 ? `${megabytes(totalBytes)} MB` : 'unknown size'
  const speed =
    bytesPerSecond !== null && Number.isFinite(bytesPerSecond) && bytesPerSecond > 0
      ? ` · ${megabytes(bytesPerSecond)} MB/s`
      : ''
  return `Downloaded ${megabytes(downloadedBytes)} MB of ${total}${speed}`
}

/** The model file must be present and close to the expected size before 100%. */
export function verifiedModelSize(
  actualBytes: number,
  expectedBytes: number,
  tolerance = 0.02
): boolean {
  if (!Number.isFinite(actualBytes) || actualBytes <= 0) return false
  if (!Number.isFinite(expectedBytes) || expectedBytes <= 0) return true
  return Math.abs(actualBytes - expectedBytes) / expectedBytes <= tolerance
}
