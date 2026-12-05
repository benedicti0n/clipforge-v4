import type { CaptionsOptions, CaptionsPlatforms } from './schema'

export const BANNED_PHRASES = [
  'delve',
  'dive into',
  'deep dive',
  'unlock',
  'unleash',
  'game-changer',
  'game changer',
  "in today's fast-paced world",
  "in today's world",
  "it's important to note",
  'elevate',
  'harness',
  'navigate the',
  'landscape',
  'realm',
  'tapestry',
  'testament',
  'embark',
  'journey',
  'transformative',
  'revolutionize',
  'seamless',
  'robust',
  'leverage',
  'furthermore',
  'moreover',
  'in conclusion',
  "let's explore",
  'buckle up',
  "here's the thing",
  'the secret sauce',
  'mind-blowing',
  'must-watch'
] as const

export const CAPTION_LIMITS: Record<string, { title?: number; caption?: number; post?: number }> = {
  youtube: { title: 70 },
  instagram: { caption: 2200 },
  tiktok: { caption: 300 },
  linkedin: { post: 3000 },
  x: { post: 270 }
}

function emojiCount(text: string): number {
  return (text.match(/\p{Extended_Pictographic}/gu) ?? []).length
}

function allText(captions: CaptionsPlatforms): string {
  return Object.values(captions)
    .flatMap((value) => {
      if (!value) return []
      if ('hashtags' in value) return [value.caption, value.hashtags.join(' ')]
      if ('title' in value) return [value.title, value.description]
      return [value.post]
    })
    .join('\n')
}

export function humanizerViolations(
  captions: CaptionsPlatforms,
  options: CaptionsOptions
): string[] {
  const violations: string[] = []
  const text = allText(captions)
  if (/[—–]/.test(text)) violations.push('Remove all em dashes and en dashes.')
  for (const phrase of BANNED_PHRASES) {
    const pattern = new RegExp(`\\b${phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i')
    if (pattern.test(text)) violations.push(`Remove banned phrase “${phrase}”.`)
  }
  const firstPerson = /\b(i|i'm|i’ve|i've|i'll|i’ll|i'd|i’d|my|me|mine)\b/i
  const mainTexts = [
    captions.youtube?.description,
    captions.instagram?.caption,
    captions.tiktok?.caption,
    captions.linkedin?.post,
    captions.x?.post
  ].filter((value): value is string => Boolean(value && value.trim()))
  if (mainTexts.length > 0 && mainTexts.some((value) => !firstPerson.test(value))) {
    violations.push('Write in the first person (I, my, me) so it sounds like your opinion.')
  }
  const allowedEmojis = options.emojis === 'none' ? 0 : 2
  if (emojiCount(text) > allowedEmojis) {
    violations.push(`Use at most ${allowedEmojis} emojis.`)
  }
  const checkHashtags = (platform: 'instagram' | 'tiktok', hashtags: string[]): void => {
    if (hashtags.length !== options.hashtagCount) {
      violations.push(
        `${platform} must have exactly ${options.hashtagCount} hashtags, got ${hashtags.length}.`
      )
    }
  }
  if (captions.instagram) checkHashtags('instagram', captions.instagram.hashtags)
  if (captions.tiktok) checkHashtags('tiktok', captions.tiktok.hashtags)
  if (captions.linkedin && (captions.linkedin.post.match(/#/g) ?? []).length > 3) {
    violations.push('LinkedIn may use at most 3 hashtags.')
  }
  if (captions.x) {
    if (captions.x.post.length > 270) violations.push('X post must be 270 characters or less.')
    if ((captions.x.post.match(/#/g) ?? []).length > 1) {
      violations.push('X may use at most 1 hashtag.')
    }
  }
  if (captions.youtube && captions.youtube.title.length > 70) {
    violations.push('YouTube title must be 70 characters or less.')
  }
  if (captions.tiktok) {
    const total = captions.tiktok.caption.length + captions.tiktok.hashtags.join(' ').length
    if (total > 2200)
      violations.push('TikTok caption plus hashtags must be 2200 characters or less.')
  }
  if (captions.instagram && captions.instagram.caption.length > 2200) {
    violations.push('Instagram caption must be 2200 characters or less.')
  }
  if (captions.linkedin && captions.linkedin.post.length > 3000) {
    violations.push('LinkedIn post must be 3000 characters or less.')
  }
  return [...new Set(violations)]
}

export function applySafeFixes(
  captions: CaptionsPlatforms,
  options: CaptionsOptions
): CaptionsPlatforms {
  const fixText = (value: string): string =>
    value
      .replace(/\s*[—–]\s*/g, ', ')
      .replace(/,\s*,/g, ',')
      .replace(/\s+([.,])/g, '$1')
  const fixHashtags = (hashtags: string[]): string[] => {
    const cleaned = hashtags
      .map((tag) => (tag.startsWith('#') ? tag : `#${tag}`).replace(/\s+/g, ''))
      .filter(Boolean)
    return cleaned.slice(0, options.hashtagCount)
  }
  return {
    ...(captions.youtube
      ? {
          youtube: {
            ...captions.youtube,
            title: fixText(captions.youtube.title).slice(0, 100),
            description: fixText(captions.youtube.description)
          }
        }
      : {}),
    ...(captions.instagram
      ? {
          instagram: {
            caption: fixText(captions.instagram.caption).slice(0, 2200),
            hashtags: fixHashtags(captions.instagram.hashtags)
          }
        }
      : {}),
    ...(captions.tiktok
      ? {
          tiktok: {
            caption: fixText(captions.tiktok.caption).slice(0, 300),
            hashtags: fixHashtags(captions.tiktok.hashtags)
          }
        }
      : {}),
    ...(captions.linkedin
      ? {
          linkedin: {
            post: fixText(captions.linkedin.post).slice(0, 3000)
          }
        }
      : {}),
    ...(captions.x
      ? {
          x: {
            post: fixText(captions.x.post).slice(0, 270)
          }
        }
      : {})
  }
}

export function captionsMarkdown(captions: CaptionsPlatforms): string {
  const sections: string[] = []
  if (captions.youtube) {
    sections.push(
      `## YouTube\n\n**${captions.youtube.title}**\n\n${captions.youtube.description.trim()}`
    )
  }
  if (captions.instagram) {
    sections.push(
      `## Instagram\n\n${captions.instagram.caption.trim()}\n\n${captions.instagram.hashtags.join(' ')}`
    )
  }
  if (captions.tiktok) {
    sections.push(
      `## TikTok\n\n${captions.tiktok.caption.trim()}\n\n${captions.tiktok.hashtags.join(' ')}`
    )
  }
  if (captions.linkedin) sections.push(`## LinkedIn\n\n${captions.linkedin.post.trim()}`)
  if (captions.x) sections.push(`## X\n\n${captions.x.post.trim()}`)
  return `${sections.join('\n\n---\n\n')}\n`
}

export function platformClipboardText(
  captions: CaptionsPlatforms,
  platform: keyof CaptionsPlatforms
): string {
  const value = captions[platform]
  if (!value) return ''
  if ('hashtags' in value) return `${value.caption.trim()}\n\n${value.hashtags.join(' ')}`
  if ('title' in value) return `${value.title.trim()}\n\n${value.description.trim()}`
  return value.post.trim()
}
