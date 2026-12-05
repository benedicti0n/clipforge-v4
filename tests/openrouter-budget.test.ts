import { describe, expect, it } from 'vitest'
import type { OpenRouterModelInfo } from '@shared/clips/schema'
import {
  DEFAULT_OPENROUTER_MODEL,
  budgetMessage,
  estimateRequestCost,
  filterModelsByBudget,
  overBudget,
  pickDefaultModelId,
  resolveModelDefault,
  sortModels
} from '@shared/openrouter/budget'

function model(
  id: string,
  promptPricePerMillion: number | null,
  extra: Partial<OpenRouterModelInfo> = {}
): OpenRouterModelInfo {
  return {
    id,
    name: id,
    contextLength: 100_000,
    maxCompletionTokens: 10_000,
    promptPricePerMillion,
    completionPricePerMillion: 1,
    supportsJsonMode: true,
    supportedParameters: [],
    reasoning: null,
    ...extra
  }
}

describe('cheap default model', () => {
  it('picks the requested DeepSeek Flash when listed', () => {
    expect(
      pickDefaultModelId([model('other/model', 1), model(DEFAULT_OPENROUTER_MODEL, 0.05)])
    ).toBe(DEFAULT_OPENROUTER_MODEL)
  })

  it('uses the first fallback that exists', () => {
    expect(
      pickDefaultModelId([
        model('other/model', 1),
        model('deepseek/deepseek-flash-latest', 0.1),
        model('deepseek/deepseek-v4-flash', 0.2)
      ])
    ).toBe('deepseek/deepseek-flash-latest')
  })

  it('keeps a stored model that is still listed', () => {
    expect(resolveModelDefault('kept/model', [model('kept/model', 2)])).toBe('kept/model')
  })

  it('replaces a stored model that disappeared', () => {
    expect(resolveModelDefault('gone/model', [model(DEFAULT_OPENROUTER_MODEL, 0.05)])).toBe(
      DEFAULT_OPENROUTER_MODEL
    )
  })
})

describe('budget model filtering', () => {
  const models = [
    model('cheap', 0.05),
    model('pricey', 1.5),
    model('favorite', 9),
    model('current', 3),
    model('unknown', null)
  ]

  it('hides models above the prompt-price limit', () => {
    const visible = filterModelsByBudget(models, {
      maxPromptPricePerM: 0.6,
      favorites: [],
      currentModelId: null,
      budgetOnly: true
    }).map((entry) => entry.id)
    expect(visible).toEqual(['cheap', 'unknown'])
  })

  it('always keeps favorites and the current model', () => {
    const visible = filterModelsByBudget(models, {
      maxPromptPricePerM: 0.6,
      favorites: ['favorite'],
      currentModelId: 'current',
      budgetOnly: true
    }).map((entry) => entry.id)
    expect(visible).toEqual(['cheap', 'favorite', 'current', 'unknown'])
  })

  it('shows everything when the toggle is off', () => {
    expect(
      filterModelsByBudget(models, {
        maxPromptPricePerM: 0.6,
        favorites: [],
        currentModelId: null,
        budgetOnly: false
      })
    ).toHaveLength(models.length)
  })

  it('sorts cheapest first with favorites pinned', () => {
    const sorted = sortModels(models, { sort: 'cheapest', favorites: ['favorite'] }).map(
      (entry) => entry.id
    )
    expect(sorted).toEqual(['favorite', 'cheap', 'pricey', 'current', 'unknown'])
  })
})

describe('request cost estimates', () => {
  it('uses chars / 3.5 for input and the feature output cap', () => {
    const estimate = estimateRequestCost({
      requestChars: 35_000,
      maxOutputTokens: 16_000,
      promptPricePerMillion: 0.05,
      completionPricePerMillion: 0.5
    })
    expect(estimate.inputTokens).toBe(10_000)
    expect(estimate.outputTokens).toBe(16_000)
    expect(estimate.costUsd).toBeCloseTo(0.0085, 6)
  })

  it('blocks only when the estimate is above the limit', () => {
    expect(overBudget(0.06, 0.05)).toBe(true)
    expect(overBudget(0.05, 0.05)).toBe(false)
    expect(overBudget(null, 0.05)).toBe(false)
    expect(budgetMessage(0.06, 0.05)).toBe('Estimated $0.0600 is over your $0.05 limit')
  })
})
