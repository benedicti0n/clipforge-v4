import { isAbsolute, relative, resolve } from 'node:path'

/** True when `target` is the same path as, or nested inside, `root` (lexical check). */
export function isPathInside(root: string, target: string): boolean {
  const resolvedRoot = resolve(root)
  const resolvedTarget = resolve(target)
  const relativePath = relative(resolvedRoot, resolvedTarget)
  return relativePath === '' || (!relativePath.startsWith('..') && !isAbsolute(relativePath))
}

export type ParsedRange =
  | { ok: true; start: number; end: number }
  | { ok: false; reason: 'none' | 'invalid' | 'unsatisfiable' }

/**
 * Parses a single-range `Range: bytes=...` header.
 * Multi-range requests are treated as invalid (we only serve one range).
 */
export function parseRange(header: string | undefined, size: number): ParsedRange {
  if (!header) return { ok: false, reason: 'none' }

  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim())
  if (!match) return { ok: false, reason: 'invalid' }

  const [, rawStart = '', rawEnd = ''] = match
  if (rawStart === '' && rawEnd === '') return { ok: false, reason: 'invalid' }
  if (size <= 0) return { ok: false, reason: 'unsatisfiable' }

  if (rawStart === '') {
    const suffix = Number(rawEnd)
    if (!Number.isInteger(suffix) || suffix <= 0) return { ok: false, reason: 'invalid' }
    return { ok: true, start: Math.max(0, size - suffix), end: size - 1 }
  }

  const start = Number(rawStart)
  const end = rawEnd === '' ? size - 1 : Number(rawEnd)
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end < start) {
    return { ok: false, reason: 'invalid' }
  }
  if (start >= size) return { ok: false, reason: 'unsatisfiable' }
  return { ok: true, start, end: Math.min(end, size - 1) }
}

const CONTENT_TYPES: Record<string, string> = {
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.mov': 'video/quicktime',
  '.webm': 'video/webm',
  '.mkv': 'video/x-matroska',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.srt': 'text/plain; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/plain; charset=utf-8'
}

export function contentTypeFor(file: string): string {
  const dot = file.lastIndexOf('.')
  const extension = dot >= 0 ? file.slice(dot).toLowerCase() : ''
  return CONTENT_TYPES[extension] ?? 'application/octet-stream'
}
