import type { CaptionPlatform, CaptionsPlatforms } from './schema'

export interface ParsedCaptionsText {
  captions: CaptionsPlatforms
  warnings: string[]
  missing: CaptionPlatform[]
  recognized: boolean
}

const MARKERS = [
  'YOUTUBE_TITLE',
  'YOUTUBE_DESCRIPTION',
  'INSTAGRAM_CAPTION',
  'INSTAGRAM_HASHTAGS',
  'TIKTOK_CAPTION',
  'TIKTOK_HASHTAGS',
  'LINKEDIN_POST',
  'X_POST',
  'END'
] as const

const MARKER_RE = /^\s*(?:[*#]{0,3})\s*\[([A-Z_]+)\]\s*(?:[*#]{0,3})\s*$/i

function stripFences(text: string): string {
  return text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .filter((line) => !/^\s*```/.test(line))
    .join('\n')
}

function hashtagsFrom(text: string): string[] {
  const seen = new Set<string>()
  const result: string[] = []
  for (const raw of text.split(/[\s,]+/)) {
    const tag = raw.trim().replace(/^#+/, '')
    if (!tag) continue
    const key = tag.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    result.push(`#${tag}`)
  }
  return result
}

function clean(text: string): string {
  return text.replace(/\n{3,}/g, '\n\n').trim()
}

/**
 * Parses the plain-text caption format from builtin-captions-v2. Markers are
 * case-insensitive and tolerate star/hash wrappers. Missing sections become empty
 * platforms with a warning instead of failing the whole job.
 */
export function parseCaptionsText(
  raw: string,
  requested: CaptionPlatform[] = ['youtube', 'instagram', 'tiktok', 'linkedin', 'x']
): ParsedCaptionsText {
  const requestedSet = new Set(requested)
  const text = stripFences(raw)
  const lines = text.split('\n')
  const sections = new Map<string, string[]>()
  let current: string | null = null
  let recognized = false

  for (const line of lines) {
    const match = MARKER_RE.exec(line)
    if (match) {
      const marker = match[1]!.toUpperCase()
      if ((MARKERS as readonly string[]).includes(marker)) {
        recognized = true
        current = marker === 'END' ? null : marker
        if (current && !sections.has(current)) sections.set(current, [])
        continue
      }
    }
    if (current) sections.get(current)!.push(line)
  }

  const get = (marker: string): string => clean((sections.get(marker) ?? []).join('\n'))
  const captions: CaptionsPlatforms = {}
  const warnings: string[] = []
  const missing: CaptionPlatform[] = []

  const youtubeTitle = get('YOUTUBE_TITLE')
  const youtubeDescription = get('YOUTUBE_DESCRIPTION')
  if (youtubeTitle || youtubeDescription) {
    captions.youtube = { title: youtubeTitle, description: youtubeDescription }
  } else if (requestedSet.has('youtube')) {
    missing.push('youtube')
  }

  const instagramCaption = get('INSTAGRAM_CAPTION')
  if (instagramCaption) {
    captions.instagram = {
      caption: instagramCaption,
      hashtags: hashtagsFrom(get('INSTAGRAM_HASHTAGS'))
    }
  } else if (requestedSet.has('instagram')) {
    missing.push('instagram')
  }

  const tiktokCaption = get('TIKTOK_CAPTION')
  if (tiktokCaption) {
    captions.tiktok = {
      caption: tiktokCaption,
      hashtags: hashtagsFrom(get('TIKTOK_HASHTAGS'))
    }
  } else if (requestedSet.has('tiktok')) {
    missing.push('tiktok')
  }

  const linkedin = get('LINKEDIN_POST')
  if (linkedin) captions.linkedin = { post: linkedin }
  else if (requestedSet.has('linkedin')) missing.push('linkedin')

  const x = get('X_POST')
  if (x) captions.x = { post: x }
  else if (requestedSet.has('x')) missing.push('x')

  if (!recognized) {
    warnings.push('The response did not contain any caption section markers.')
  } else if (missing.length > 0) {
    warnings.push(`Missing caption sections: ${missing.join(', ')}.`)
  }

  return { captions, warnings, missing, recognized }
}
