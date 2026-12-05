import { z } from 'zod'
import { PromptBucketSchema } from '../clips/schema'

export interface ParsedPrompt {
  meta: Record<string, string>
  content: string
}

/** Parses a small YAML-ish front matter block (scalars only) from a prompt file. */
export function parseFrontMatter(text: string): ParsedPrompt {
  const normalized = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  if (!normalized.startsWith('---\n')) return { meta: {}, content: normalized.trim() }
  const end = normalized.indexOf('\n---', 4)
  if (end < 0) return { meta: {}, content: normalized.trim() }
  const block = normalized.slice(4, end)
  const content = normalized
    .slice(end + 4)
    .replace(/^\n+/, '')
    .trim()
  const meta: Record<string, string> = {}
  for (const line of block.split('\n')) {
    const match = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(line.trim())
    if (match) meta[match[1]!] = match[2]!.trim()
  }
  return { meta, content }
}

export function toFrontMatter(meta: Record<string, string>, content: string): string {
  const lines = Object.entries(meta).map(([key, value]) => `${key}: ${value}`)
  return `---\n${lines.join('\n')}\n---\n\n${content.trim()}\n`
}

export const PromptFrontMatterSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  bucket: PromptBucketSchema,
  version: z.coerce.number().int().min(1)
})

export interface PromptVariables {
  videoTitle: string
  videoDuration: string
  language: string
  /** v1 prompts still use this; v2 prompts ignore it. */
  maxClips?: number
}

export function fillPromptVariables(content: string, variables: PromptVariables): string {
  return content
    .replaceAll('{{videoTitle}}', variables.videoTitle)
    .replaceAll('{{videoDuration}}', variables.videoDuration)
    .replaceAll('{{language}}', variables.language)
    .replaceAll('{{maxClips}}', String(variables.maxClips ?? 10))
}

export function composeSystemPrompt(
  promptContent: string,
  contract: string,
  variables: PromptVariables
): string {
  return `${fillPromptVariables(promptContent, variables).trim()}\n\n${contract.trim()}`
}

export function formatDurationHms(ms: number): string {
  const totalSeconds = Math.max(0, Math.round(ms / 1000))
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}
