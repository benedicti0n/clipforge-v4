import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseSrt, serializeSrt, SrtParseError } from '@shared/srt'

const fixture = (name: string): string => readFileSync(join(__dirname, 'fixtures', name), 'utf8')

describe('parseSrt', () => {
  it('parses the sample fixture', () => {
    const entries = parseSrt(fixture('sample.srt'))
    expect(entries).toHaveLength(3)
    expect(entries[0]).toEqual({
      index: 1,
      startMs: 1_000,
      endMs: 4_500,
      text: 'Welcome to the show.'
    })
    expect(entries[1]?.text).toBe('Today we are talking about building a\nlocal-first video app.')
    expect(entries[2]?.startMs).toBe(62_125)
  })

  it('handles a BOM and CRLF line endings', () => {
    expect(parseSrt(fixture('sample-bom-crlf.srt'))).toEqual(parseSrt(fixture('sample.srt')))
  })

  it('tolerates missing index lines', () => {
    const entries = parseSrt(
      '00:00:01,000 --> 00:00:02,000\nHello\n\n00:00:03,000 --> 00:00:04,000\nWorld'
    )
    expect(entries.map((entry) => entry.index)).toEqual([1, 2])
    expect(entries.map((entry) => entry.text)).toEqual(['Hello', 'World'])
  })

  it('tolerates extra blank lines', () => {
    const entries = parseSrt(
      '\n\n\n1\n00:00:01,000 --> 00:00:02,000\nHello\n\n\n\n2\n00:00:03,000 --> 00:00:04,000\nWorld\n\n'
    )
    expect(entries).toHaveLength(2)
  })

  it('ignores cue settings after the end timestamp', () => {
    const entries = parseSrt('1\n00:00:01,000 --> 00:00:02,000 align:start position:10%\nHello')
    expect(entries[0]?.text).toBe('Hello')
    expect(entries[0]?.endMs).toBe(2_000)
  })

  it('returns an empty array for blank input', () => {
    expect(parseSrt('')).toEqual([])
    expect(parseSrt('\n\n  \n')).toEqual([])
  })

  it('throws on malformed blocks', () => {
    expect(() => parseSrt('not a subtitle')).toThrow(SrtParseError)
    expect(() => parseSrt('1\n00:00:05,000 --> 00:00:01,000\nBackwards')).toThrow(SrtParseError)
  })
})

describe('serializeSrt', () => {
  it('serializes entries with a trailing newline', () => {
    const text = serializeSrt([
      { index: 1, startMs: 1_000, endMs: 2_500, text: 'Hello' },
      { index: 2, startMs: 3_000, endMs: 4_000, text: 'World' }
    ])
    expect(text).toBe(
      '1\n00:00:01,000 --> 00:00:02,500\nHello\n\n2\n00:00:03,000 --> 00:00:04,000\nWorld\n'
    )
  })

  it('round-trips the sample fixture', () => {
    const entries = parseSrt(fixture('sample.srt'))
    expect(parseSrt(serializeSrt(entries))).toEqual(entries)
  })

  it('assigns sequential indexes when an index is not positive', () => {
    const text = serializeSrt([{ index: 0, startMs: 0, endMs: 1_000, text: 'One' }])
    expect(text.startsWith('1\n')).toBe(true)
  })
})
