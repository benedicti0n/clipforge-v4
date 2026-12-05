import { DEFAULT_OPENROUTER_MODEL, resolveModelDefault } from '@shared/openrouter/budget'
import type { SettingsPatch } from '@shared/schemas/settings'
import type { OpenRouterClient } from './services/openrouter'
import type { SettingsStore } from './stores/settings-store'

/**
 * Applies the cheap default immediately so a fresh install (or a cleared
 * selection) never falls back to an arbitrary/expensive model. The model list
 * is not needed for this step.
 */
export async function applyImmediateModelDefaults(settings: SettingsStore): Promise<void> {
  const current = settings.get()
  const favorites = new Set(current.favoriteOpenRouterModels)
  favorites.add(DEFAULT_OPENROUTER_MODEL)
  const patch: SettingsPatch = {}
  if (!current.openrouterModel) patch.openrouterModel = DEFAULT_OPENROUTER_MODEL
  if (!current.captionsModel) patch.captionsModel = DEFAULT_OPENROUTER_MODEL
  if (favorites.size !== current.favoriteOpenRouterModels.length) {
    patch.favoriteOpenRouterModels = [...favorites]
  }
  if (Object.keys(patch).length > 0) await settings.update(patch)
}

/**
 * Replaces a stored model that is no longer listed by OpenRouter with the
 * cheap default. Keeps a still-valid user choice untouched.
 */
export async function reconcileModelDefaults(
  settings: SettingsStore,
  openrouter: OpenRouterClient
): Promise<void> {
  const models = await openrouter.getModels()
  const current = settings.get()
  const nextClips = resolveModelDefault(current.openrouterModel, models.models)
  const nextCaptions = resolveModelDefault(current.captionsModel, models.models)
  const favorites = new Set(current.favoriteOpenRouterModels)
  favorites.add(DEFAULT_OPENROUTER_MODEL)
  const patch: SettingsPatch = {}
  if (nextClips !== current.openrouterModel) patch.openrouterModel = nextClips
  if (nextCaptions !== current.captionsModel) patch.captionsModel = nextCaptions
  if (favorites.size !== current.favoriteOpenRouterModels.length) {
    patch.favoriteOpenRouterModels = [...favorites]
  }
  if (Object.keys(patch).length > 0) await settings.update(patch)
}
