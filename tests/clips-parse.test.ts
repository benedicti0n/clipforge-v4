import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { extractJsonArray, parseClipArray, ClipParseError } from '@shared/clips/parse'

const trailing = readFileSync(join(__dirname, 'fixtures', 'clips-trailing-comma.json'), 'utf8')

describe('clips parsing', () => {
  it('strips markdown fences and prose', () => {
    const raw = 'Here are the clips:\n```json\n[{"startTime":"00:00:01,000"}]\n```\nDone.'
    expect(extractJsonArray(raw)).toBe('[{"startTime":"00:00:01,000"}]')
  })

  it('repairs the brief sample with a trailing comma', () => {
    const parsed = parseClipArray(trailing, null)
    expect(parsed.items).toHaveLength(1)
    expect(parsed.repaired).toBe(true)
    expect(parsed.warnings[0]).toContain('repaired')
  })

  it('recovers a truncated array and drops the incomplete item', () => {
    const parsed = parseClipArray(
      '[{"startTime":"00:00:01,000","endTime":"00:00:02,000","topic":"one"},{"startTime":"00:00:03,000","endTime":"00:00:04,000","topic":"two"},{"startTime":"00:00:05',
      'length'
    )
    expect(parsed.items).toHaveLength(2)
    expect(parsed.truncated).toBe(true)
    expect(parsed.warnings.join(' ')).toContain('cut off')
  })

  it('rejects garbage with a typed error', () => {
    expect(() => parseClipArray('I cannot do that.', null)).toThrow(ClipParseError)
    expect(() => parseClipArray('{"not":"an array"}', null)).toThrow(ClipParseError)
  })
})
