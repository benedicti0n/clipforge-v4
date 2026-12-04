import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { AppError } from '@shared/errors'
import { parseFfprobeJson, parseFrameRate } from '@main/services/ffmpeg/probe'

const fixture = JSON.parse(
  readFileSync(join(__dirname, 'fixtures', 'ffprobe.json'), 'utf8')
) as unknown

describe('parseFfprobeJson', () => {
  it('extracts the fields the info card and preview need', () => {
    expect(parseFfprobeJson(fixture)).toEqual({
      durationMs: 2_000,
      width: 320,
      height: 180,
      fps: 30,
      videoCodec: 'h264',
      audioCodec: 'aac',
      bitrate: 176_168,
      rotation: 0,
      sizeBytes: 44_042
    })
  })

  it('reads rotation from side data and fractional fps', () => {
    const copied = structuredClone(fixture) as {
      streams: Array<{ codec_type?: string; side_data_list?: unknown[]; avg_frame_rate?: string }>
    }
    const video = copied.streams.find((stream) => stream.codec_type === 'video')
    if (!video) throw new Error('fixture missing video')
    video.side_data_list = [{ rotation: -90 }]
    video.avg_frame_rate = '30000/1001'
    const parsed = parseFfprobeJson(copied)
    expect(parsed.rotation).toBe(-90)
    expect(parsed.fps).toBeCloseTo(29.97, 2)
  })

  it('throws a typed error for a file without video', () => {
    expect(() => parseFfprobeJson({ streams: [], format: {} })).toThrow(AppError)
    expect(() => parseFfprobeJson({ nope: true })).toThrow(AppError)
  })
})

describe('parseFrameRate', () => {
  it('parses rational frame rates', () => {
    expect(parseFrameRate('30/1')).toBe(30)
    expect(parseFrameRate('30000/1001')).toBeCloseTo(29.97, 2)
    expect(parseFrameRate('0/0')).toBe(0)
    expect(parseFrameRate(undefined)).toBe(0)
  })
})
