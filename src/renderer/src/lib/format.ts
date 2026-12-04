export function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message
  if (typeof error === 'string') return error
  return 'Something went wrong'
}

export function formatRelative(iso: string): string {
  const then = Date.parse(iso)
  if (Number.isNaN(then)) return 'unknown'
  const delta = Date.now() - then
  if (delta < 45_000) return 'just now'
  if (delta < 3_600_000) return `${Math.max(1, Math.round(delta / 60_000))}m ago`
  if (delta < 86_400_000) return `${Math.round(delta / 3_600_000)}h ago`
  if (delta < 7 * 86_400_000) return `${Math.round(delta / 86_400_000)}d ago`
  return new Date(then).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

export function formatDateTime(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return 'unknown'
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit'
  })
}
