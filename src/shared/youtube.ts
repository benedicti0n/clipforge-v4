export class YouTubeUrlError extends Error {
  readonly code = 'INVALID_YOUTUBE_URL'

  constructor(message: string) {
    super(message)
    this.name = 'YouTubeUrlError'
  }
}

export interface YouTubeVideoRef {
  videoId: string
  canonicalUrl: string
  host: string
}

const VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/

function videoIdFrom(value: string | null): string | null {
  if (!value) return null
  const id = value.trim()
  return VIDEO_ID_RE.test(id) ? id : null
}

/**
 * Validates a YouTube video URL with URL parsing (not regex alone) and normalizes it
 * to a single-video watch URL. Playlist-only URLs are rejected.
 */
export function parseYouTubeUrl(value: string): YouTubeVideoRef {
  const input = value.trim()
  if (!input) throw new YouTubeUrlError('Paste a YouTube video URL first.')

  let url: URL
  try {
    url = new URL(input)
  } catch {
    throw new YouTubeUrlError('That does not look like a valid URL.')
  }

  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new YouTubeUrlError('YouTube links must use http or https.')
  }

  const host = url.hostname.toLowerCase()
  let videoId: string | null = null

  if (host === 'youtu.be' || host === 'www.youtu.be') {
    const [, first] = url.pathname.split('/')
    videoId = videoIdFrom(first ?? null)
  } else if (host === 'youtube.com' || host === 'www.youtube.com' || host === 'm.youtube.com') {
    const path = url.pathname.replace(/\/+$/, '') || '/'
    if (path === '/watch') {
      videoId = videoIdFrom(url.searchParams.get('v'))
    } else if (path === '/shorts' || path.startsWith('/shorts/')) {
      videoId = videoIdFrom(path.split('/')[2] ?? null)
    }
  } else {
    throw new YouTubeUrlError('Only youtube.com, m.youtube.com and youtu.be links are supported.')
  }

  if (!videoId) {
    if (url.searchParams.has('list') || url.pathname.includes('playlist')) {
      throw new YouTubeUrlError(
        'Playlist links are not supported. Open one video and use its watch or Shorts URL.'
      )
    }
    throw new YouTubeUrlError('Could not find an 11-character YouTube video id in that link.')
  }

  return {
    videoId,
    canonicalUrl: `https://www.youtube.com/watch?v=${videoId}`,
    host
  }
}
