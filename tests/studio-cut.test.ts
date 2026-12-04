import { describe, expect, it } from 'vitest'
import {
  clampTrim,
  cutHash,
  isCutStale,
  parseKeyframeTimes,
  pickCutStart,
  planCut
} from '@shared/studio/cut'

describe('keyframe parsing', () => {
  it('parses csv pts_time lines and ignores noise', () => {
    const output = '\n0.000000\n12.345000\n12.345000,side\nbad\n-1\n\n30.5\n'
    expect(parseKeyframeTimes(output)).toEqual([0, 12_345, 30_500])
  })

  it('picks the last keyframe at or before the wanted start', () => {
    expect(pickCutStart(10_000, [0, 4_000, 8_000, 12_000])).toBe(8_000)
    expect(pickCutStart(8_000, [0, 4_000, 8_000])).toBe(8_000)
    expect(pickCutStart(500, [4_000])).toBe(0)
    expect(pickCutStart(2_000, [])).toBe(0)
  })
})

describe('cut planning', () => {
  it('applies padding, clamps to the source and computes trimBefore frames', () => {
    const plan = planCut({
      clipStartMs: 10_000,
      clipEndMs: 40_000,
      paddingSec: 2,
      sourceDurationMs: 117_000,
      fps: 30,
      keyframeTimesMs: [0, 4_000, 8_000, 12_000, 36_000]
    })
    expect(plan).toEqual({
      wantStartMs: 8_000,
      wantEndMs: 42_000,
      cutStartMs: 8_000,
      cutEndMs: 42_000,
      trimBeforeFrames: 60,
      durationMs: 34_000
    })
  })

  it('clamps the start at zero and the end at source duration', () => {
    const plan = planCut({
      clipStartMs: 1_000,
      clipEndMs: 116_500,
      paddingSec: 5,
      sourceDurationMs: 117_000,
      fps: 25,
      keyframeTimesMs: [0]
    })
    expect(plan.wantStartMs).toBe(0)
    expect(plan.wantEndMs).toBe(117_000)
    expect(plan.cutStartMs).toBe(0)
    expect(plan.trimBeforeFrames).toBe(25)
  })

  it('rounds trimBefore to the nearest frame and never goes negative', () => {
    const plan = planCut({
      clipStartMs: 10_020,
      clipEndMs: 20_000,
      paddingSec: 0,
      sourceDurationMs: 30_000,
      fps: 30,
      keyframeTimesMs: [10_000]
    })
    expect(plan.trimBeforeFrames).toBe(1)
  })

  it('hashes start/end/padding and detects stale cuts', () => {
    const hash = cutHash(10_000, 40_000, 2)
    expect(hash).toBe(cutHash(10_000, 40_000, 2))
    expect(hash).not.toBe(cutHash(10_001, 40_000, 2))
    expect(hash).not.toBe(cutHash(10_000, 40_001, 2))
    expect(hash).not.toBe(cutHash(10_000, 40_000, 3))
    expect(isCutStale({ hash, paddingSec: 2 }, 10_000, 40_000, 2)).toBe(false)
    expect(isCutStale({ hash, paddingSec: 2 }, 10_500, 40_000, 2)).toBe(true)
    expect(isCutStale(null, 10_000, 40_000, 2)).toBe(true)
  })
})

describe('fine trim clamps', () => {
  it('keeps the range inside the cut and at least 500 ms long', () => {
    expect(clampTrim(9_000, 25_000, 8_000, 30_000)).toEqual({ startMs: 9_000, endMs: 25_000 })
    expect(clampTrim(2_000, 45_000, 8_000, 30_000)).toEqual({ startMs: 8_000, endMs: 30_000 })
    expect(clampTrim(10_000, 10_100, 8_000, 30_000)).toEqual({
      startMs: 10_000,
      endMs: 10_500
    })
    expect(clampTrim(29_900, 30_000, 8_000, 30_000)).toEqual({
      startMs: 29_500,
      endMs: 30_000
    })
  })
})
