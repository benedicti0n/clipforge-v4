import { describe, expect, it } from 'vitest'
import {
  contextWarning,
  estimateCostUsd,
  estimateTokens,
  outputAllowance
} from '@shared/clips/tokens'

describe('token and cost math', () => {
  it('estimates tokens as chars / 3.5', () => {
    expect(estimateTokens('abcdefg')).toBe(2)
    expect(estimateTokens(350)).toBe(100)
  })

  it('caps output allowance at 32k', () => {
    expect(outputAllowance({ maxCompletionTokens: 100_000 })).toBe(32_000)
    expect(outputAllowance({ maxCompletionTokens: 4_096 })).toBe(4_096)
    expect(outputAllowance({ maxCompletionTokens: null })).toBe(32_000)
  })

  it('calculates cost from per-million prices', () => {
    expect(
      estimateCostUsd({
        inputTokens: 1_000_000,
        outputTokens: 1_000_000,
        promptPricePerMillion: 0.5,
        completionPricePerMillion: 1.5
      })
    ).toBe(2)
    expect(
      estimateCostUsd({
        inputTokens: 100,
        outputTokens: 100,
        promptPricePerMillion: null,
        completionPricePerMillion: 1
      })
    ).toBeNull()
  })

  it('warns above 90% of context', () => {
    expect(contextWarning(95_000, 100_000)).toContain('over 90%')
    expect(contextWarning(10_000, 100_000)).toBeNull()
  })
})
