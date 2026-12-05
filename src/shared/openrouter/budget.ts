import type { OpenRouterModelInfo } from '../clips/schema'
import { estimateCostUsd, estimateTokens } from '../clips/tokens'

/** Cheap default model Ashesh asked for; verified against the live OpenRouter list. */
export const DEFAULT_OPENROUTER_MODEL = 'deepseek/deepseek-v4.1-flash'
export const FALLBACK_OPENROUTER_MODELS = [
  'deepseek/deepseek-flash-latest',
  'deepseek/deepseek-v4-flash'
] as const

export const DEFAULT_MAX_COST_PER_REQUEST_USD = 0.05
export const DEFAULT_MAX_PROMPT_PRICE_PER_M = 0.6
export const DEFAULT_CLIPS_MAX_TOKENS = 16_000
export const DEFAULT_CAPTIONS_MAX_TOKENS = 4_000

export type ModelSort = 'name' | 'cheapest' | 'context'

type ModelIdentity = Pick<OpenRouterModelInfo, 'id'>

/** First available of the preferred cheap ids, or null when none is listed. */
export function pickDefaultModelId(models: ModelIdentity[]): string | null {
  const ids = new Set(models.map((model) => model.id))
  for (const id of [DEFAULT_OPENROUTER_MODEL, ...FALLBACK_OPENROUTER_MODELS]) {
    if (ids.has(id)) return id
  }
  return null
}

/**
 * Keep the stored model when it still exists, otherwise fall back to the cheap
 * default. When the model list is empty, the cheap default is returned so a
 * fresh install still has a sensible selection.
 */
export function resolveModelDefault(stored: string | null, models: ModelIdentity[]): string {
  if (stored && (models.length === 0 || models.some((model) => model.id === stored))) {
    return stored
  }
  return pickDefaultModelId(models) ?? DEFAULT_OPENROUTER_MODEL
}

export function filterModelsByBudget(
  models: OpenRouterModelInfo[],
  options: {
    maxPromptPricePerM: number
    favorites: string[]
    currentModelId: string | null
    budgetOnly: boolean
  }
): OpenRouterModelInfo[] {
  if (!options.budgetOnly) return models
  return models.filter((model) => {
    if (options.favorites.includes(model.id)) return true
    if (model.id === options.currentModelId) return true
    if (model.promptPricePerMillion === null) return true
    return model.promptPricePerMillion <= options.maxPromptPricePerM
  })
}

export function sortModels(
  models: OpenRouterModelInfo[],
  options: { sort: ModelSort; favorites: string[] }
): OpenRouterModelInfo[] {
  const price = (model: OpenRouterModelInfo): number =>
    model.promptPricePerMillion ?? Number.POSITIVE_INFINITY
  return [...models].sort((a, b) => {
    const aFav = options.favorites.includes(a.id) ? -1 : 0
    const bFav = options.favorites.includes(b.id) ? -1 : 0
    if (aFav !== bFav) return aFav - bFav
    if (options.sort === 'cheapest') {
      const difference = price(a) - price(b)
      if (difference !== 0) return difference
    }
    if (options.sort === 'context') {
      const difference = b.contextLength - a.contextLength
      if (difference !== 0) return difference
    }
    return a.name.localeCompare(b.name)
  })
}

export interface RequestCostEstimate {
  inputTokens: number
  outputTokens: number
  costUsd: number | null
}

export function estimateRequestCost(options: {
  requestChars: number
  maxOutputTokens: number
  promptPricePerMillion: number | null
  completionPricePerMillion: number | null
}): RequestCostEstimate {
  const inputTokens = estimateTokens(options.requestChars)
  return {
    inputTokens,
    outputTokens: options.maxOutputTokens,
    costUsd: estimateCostUsd({
      inputTokens,
      outputTokens: options.maxOutputTokens,
      promptPricePerMillion: options.promptPricePerMillion,
      completionPricePerMillion: options.completionPricePerMillion
    })
  }
}

export function overBudget(costUsd: number | null, limitUsd: number): boolean {
  return costUsd !== null && costUsd > limitUsd
}

export function budgetMessage(costUsd: number, limitUsd: number): string {
  return `Estimated $${costUsd.toFixed(4)} is over your $${limitUsd.toFixed(2)} limit`
}
