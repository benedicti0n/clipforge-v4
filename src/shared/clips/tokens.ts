import type { OpenRouterModelInfo } from './schema'

export const MAX_OUTPUT_ALLOWANCE = 32_000

export function estimateTokens(textOrChars: string | number): number {
  const chars = typeof textOrChars === 'number' ? textOrChars : textOrChars.length
  return Math.ceil(chars / 3.5)
}

export function outputAllowance(model: Pick<OpenRouterModelInfo, 'maxCompletionTokens'>): number {
  return Math.min(model.maxCompletionTokens ?? MAX_OUTPUT_ALLOWANCE, MAX_OUTPUT_ALLOWANCE)
}

export function estimateCostUsd(options: {
  inputTokens: number
  outputTokens: number
  promptPricePerMillion: number | null
  completionPricePerMillion: number | null
}): number | null {
  if (options.promptPricePerMillion === null || options.completionPricePerMillion === null) {
    return null
  }
  return (
    (options.inputTokens * options.promptPricePerMillion +
      options.outputTokens * options.completionPricePerMillion) /
    1_000_000
  )
}

export function contextWarning(inputTokens: number, contextLength: number): string | null {
  if (contextLength > 0 && inputTokens > contextLength * 0.9) {
    return `Input is ~${inputTokens.toLocaleString()} tokens, over 90% of the model's ${contextLength.toLocaleString()} token context.`
  }
  return null
}
