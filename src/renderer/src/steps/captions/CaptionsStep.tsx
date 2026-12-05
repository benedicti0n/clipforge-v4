import { useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  Check,
  Copy,
  Download,
  Loader2,
  RefreshCw,
  Sparkles,
  Wand2
} from 'lucide-react'
import { toast } from 'sonner'
import type { CaptionPlatform, CaptionsPlatforms, Project, Settings } from '@shared/ipc-contract'
import { CAPTION_PLATFORMS, CAPTION_TONES } from '@shared/captions/schema'
import { platformClipboardText } from '@shared/captions/humanizer'
import { budgetMessage } from '@shared/openrouter/budget'
import { formatShort } from '@shared/time'
import { call } from '@renderer/lib/api'
import { errorMessage } from '@renderer/lib/format'
import { cn } from '@renderer/lib/utils'
import { useAppStore } from '@renderer/stores/app-store'
import { Badge } from '@renderer/components/ui/badge'
import { Button } from '@renderer/components/ui/button'
import { Card } from '@renderer/components/ui/card'
import { Input } from '@renderer/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@renderer/components/ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@renderer/components/ui/tabs'
import { ModelPicker } from '@renderer/steps/clips/ClipsStep'

const LABELS: Record<CaptionPlatform, string> = {
  youtube: 'YouTube',
  instagram: 'Instagram',
  tiktok: 'TikTok',
  linkedin: 'LinkedIn',
  x: 'X'
}

function Counter({ value, limit }: { value: string; limit: number }) {
  const ratio = value.length / limit
  return (
    <span
      className={cn(
        'text-2xs',
        ratio > 1
          ? 'text-[var(--danger)]'
          : ratio > 0.9
            ? 'text-[var(--warning)]'
            : 'text-muted-foreground'
      )}
    >
      {value.length}/{limit}
    </span>
  )
}

function CopyButton({ text }: { text: string }) {
  return (
    <button
      type="button"
      onClick={() =>
        void call(window.api.system.copyText(text)).then(() => toast.success('Copied'))
      }
      className="ml-1 inline-flex items-center gap-0.5 text-2xs text-accent"
    >
      <Copy className="size-2.5" /> Copy
    </button>
  )
}

function fieldCls(): string {
  return 'w-full rounded-md border border-border/60 bg-background/40 px-2 py-1.5 text-2xs outline-none'
}

export function CaptionsStep({ project }: { project: Project }) {
  const settings = useAppStore((s) => s.settings)
  const state = useAppStore((s) => s.captionsState)
  const loading = useAppStore((s) => s.captionsLoading)
  const openrouterModels = useAppStore((s) => s.openrouterModels)
  const models = openrouterModels?.models ?? []
  const job = useAppStore((s) => s.currentJob)
  const refreshState = useAppStore((s) => s.refreshCaptionsState)
  const refreshModels = useAppStore((s) => s.refreshOpenRouterModels)
  const modelsLoading = useAppStore((s) => s.modelsLoading)
  const toggleFavorite = useAppStore((s) => s.toggleFavoriteModel)
  const generate = useAppStore((s) => s.generateCaptions)
  const generateBatch = useAppStore((s) => s.generateCaptionsBatch)
  const cancelJob = useAppStore((s) => s.cancelJob)
  const save = useAppStore((s) => s.saveCaptions)
  const restore = useAppStore((s) => s.restoreCaptionsHistory)
  const updateSettings = useAppStore((s) => s.updateSettings)
  const openOutput = useAppStore((s) => s.openOutputFolder)
  const setActiveStep = useAppStore((s) => s.setActiveStep)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [platform, setPlatform] = useState<CaptionPlatform>('youtube')
  const [draft, setDraft] = useState<CaptionsPlatforms>({})
  const [checked, setChecked] = useState<Set<string>>(new Set())
  const [budgetNotice, setBudgetNotice] = useState<{
    costUsd: number
    limitUsd: number
    clipIds: string[]
    platform?: CaptionPlatform
  } | null>(null)
  const [loaded, setLoaded] = useState('')
  const saveTimer = useRef<number | null>(null)
  const selected = state?.clips.find((c) => c.clipId === selectedId) ?? state?.clips[0] ?? null
  const record = selected?.record ?? null
  const generating =
    job?.type === 'captions.llm' && (job.status === 'running' || job.status === 'queued')

  useEffect(() => {
    void refreshState(project.id)
    void refreshModels()
  }, [project.id, refreshState, refreshModels])

  useEffect(() => {
    if (!state) return
    if (checked.size === 0) {
      // Exported clips are selected by default.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setChecked(new Set(state.clips.filter((clip) => clip.exported).map((clip) => clip.clipId)))
    }
  }, [state, checked.size])

  useEffect(() => {
    if (!record || !selected) return
    const key = `${selected.clipId}:${record.updatedAt}`
    if (key !== loaded) {
      // Syncing the editor draft from the saved record is intentional.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setDraft(record.current)
      setLoaded(key)
    }
  }, [record, selected, loaded])

  const changeField = (next: CaptionsPlatforms): void => {
    setDraft(next)
    if (saveTimer.current) window.clearTimeout(saveTimer.current)
    saveTimer.current = window.setTimeout(() => {
      if (selected) void save(selected.clipId, next)
    }, 500)
  }

  const option = async (patch: Partial<Settings>): Promise<void> => {
    await updateSettings(patch)
  }

  const attemptGenerate = async (
    clipIds: string[],
    allowOverBudget = false,
    platform?: CaptionPlatform
  ): Promise<void> => {
    if (clipIds.length === 0) return
    if (!allowOverBudget) {
      try {
        const estimate = await call(window.api.captions.estimate(project.id, clipIds[0]!))
        if (
          estimate.estimatedCostUsd !== null &&
          estimate.estimatedCostUsd > estimate.maxCostPerRequestUsd
        ) {
          setBudgetNotice({
            costUsd: estimate.estimatedCostUsd,
            limitUsd: estimate.maxCostPerRequestUsd,
            clipIds,
            platform
          })
          return
        }
      } catch (error) {
        toast.error(errorMessage(error))
        return
      }
    }
    setBudgetNotice(null)
    if (clipIds.length === 1) {
      await generate(clipIds[0]!, platform, allowOverBudget)
    } else {
      await generateBatch(clipIds, allowOverBudget)
    }
  }

  const platforms = record
    ? CAPTION_PLATFORMS.filter((key) =>
        record.options.platforms.length > 0
          ? record.options.platforms.includes(key)
          : Boolean(record.current[key])
      )
    : []
  const active = platforms.includes(platform) ? platform : (platforms[0] ?? 'youtube')
  const opt = settings

  return (
    <div className="fade-up space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full border border-border/70 bg-background/30 px-2.5 py-1 text-2xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
              Step 05 of 05
            </span>
            <span className="rounded-full border border-border/60 px-2.5 py-1 text-2xs text-muted-foreground">
              Phase 6
            </span>
            {project.steps.captions === 'done' && (
              <Badge variant="success">
                <Check className="size-2.5" /> Captions saved
              </Badge>
            )}
            <span className="text-2xs text-muted-foreground">
              {state?.clips.length ?? 0} clips · {models.length} models
            </span>
          </div>
          <h1 className="mt-2.5 text-xl font-semibold tracking-[-0.02em] sm:text-xl">
            Captions that sound human
          </h1>
          <p className="mt-1 max-w-[760px] text-xs leading-relaxed text-muted-foreground">
            One request per clip. The humanizer catches dashes, clichés, emoji counts and platform
            limits, rewrites once, then saves editable captions and a paste-ready markdown file.
          </p>
        </div>
        <Button variant="outline" className="gap-2" onClick={() => void openOutput()}>
          <Download className="size-4" /> Open output folder
        </Button>
      </div>

      {job?.type === 'captions.llm' && job.status === 'failed' && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[rgba(239,107,107,0.25)] bg-[rgba(239,107,107,0.06)] px-3 py-2 text-2xs text-[var(--danger)]">
          <span className="min-w-0 flex-1">{job.error ?? 'Captions generation failed.'}</span>
          <Button
            size="sm"
            variant="outline"
            className="h-6 text-2xs"
            onClick={() => selected && void attemptGenerate([selected.clipId])}
          >
            <RefreshCw className="size-2.5" /> Retry
          </Button>
        </div>
      )}

      {budgetNotice && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[rgba(239,107,107,0.25)] bg-[rgba(239,107,107,0.06)] px-3 py-2 text-2xs text-[var(--danger)]">
          <span className="min-w-0 flex-1">
            {budgetMessage(budgetNotice.costUsd, budgetNotice.limitUsd)}
          </span>
          <Button
            size="sm"
            variant="outline"
            className="h-6 text-2xs"
            onClick={() => void attemptGenerate(budgetNotice.clipIds, true, budgetNotice.platform)}
          >
            Allow once
          </Button>
        </div>
      )}

      <div className="grid gap-4 xl:grid-cols-[220px_280px_minmax(0,1fr)]">
        <Card className="max-h-[650px] overflow-hidden">
          <div className="flex flex-wrap items-center gap-1 border-b border-border/50 px-3 py-2">
            <span className="text-2xs font-semibold">Clips</span>
            <Button
              size="sm"
              variant="ghost"
              className="h-6 px-1.5 text-2xs"
              onClick={() => state && setChecked(new Set(state.clips.map((clip) => clip.clipId)))}
            >
              All
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="h-6 px-1.5 text-2xs"
              onClick={() => setChecked(new Set())}
            >
              None
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="ml-auto h-6 gap-1 px-1.5 text-2xs"
              disabled={checked.size === 0 || generating}
              onClick={() => void attemptGenerate([...checked])}
            >
              {generating ? (
                <Loader2 className="size-2.5 animate-spin" />
              ) : (
                <Wand2 className="size-2.5" />
              )}{' '}
              Generate selected
            </Button>
            {generating && (
              <Button
                size="sm"
                variant="ghost"
                className="h-6 px-1.5 text-2xs text-[var(--danger)]"
                onClick={() => void cancelJob()}
              >
                Cancel all
              </Button>
            )}
          </div>
          <div className="max-h-[600px] space-y-1 overflow-auto p-1.5">
            {loading && !state ? (
              <div className="p-3 text-2xs text-muted-foreground">
                <Loader2 className="mr-1 inline size-3 animate-spin" /> Loading…
              </div>
            ) : (
              state?.clips.map((clip) => (
                <button
                  key={clip.clipId}
                  type="button"
                  onClick={() => {
                    setSelectedId(clip.clipId)
                    setDraft(clip.record?.current ?? {})
                    setLoaded('')
                  }}
                  className={cn(
                    'w-full rounded-lg border p-1.5 text-left',
                    selected?.clipId === clip.clipId
                      ? 'border-primary/50 bg-[var(--accent-soft)]'
                      : 'border-transparent hover:border-border/50'
                  )}
                >
                  <div className="truncate text-2xs font-medium">{clip.topic}</div>
                  <div className="mt-0.5 flex flex-wrap gap-1 text-2xs text-muted-foreground">
                    <span>{formatShort(clip.durationMs)}</span>
                    <span className={clip.exported ? 'text-[var(--success)]' : ''}>
                      {clip.exported ? 'exported' : 'Not exported yet'}
                    </span>
                    {clip.record && <span className="text-accent">Captions ✓</span>}
                  </div>
                </button>
              ))
            )}
          </div>
        </Card>

        <Card className="space-y-2 p-3">
          <div className="text-2xs font-semibold">Options</div>
          <div className="space-y-1 text-2xs text-muted-foreground">
            <div>Model</div>
            <ModelPicker
              models={models}
              modelId={opt?.captionsModel ?? models[0]?.id ?? null}
              loading={modelsLoading}
              favorites={settings?.favoriteOpenRouterModels ?? []}
              maxPromptPricePerM={settings?.maxPromptPricePerM}
              onSelect={(model) => void option({ captionsModel: model.id })}
              onFavorite={(id) => void toggleFavorite(id)}
              onRefresh={() => void refreshModels(true)}
            />
          </div>
          <div className="grid grid-cols-2 gap-1 text-2xs">
            {CAPTION_PLATFORMS.map((key) => (
              <label key={key} className="flex items-center gap-1">
                <input
                  type="checkbox"
                  checked={opt?.captionPlatforms.includes(key) ?? true}
                  onChange={(e) => {
                    const cur = opt?.captionPlatforms ?? [...CAPTION_PLATFORMS]
                    void option({
                      captionPlatforms: e.target.checked
                        ? [...cur, key]
                        : cur.filter((x) => x !== key)
                    })
                  }}
                />
                {LABELS[key]}
              </label>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <label className="space-y-1 text-2xs text-muted-foreground">
              Tone
              <Select
                value={opt?.captionTone ?? 'educational'}
                onValueChange={(v) => void option({ captionTone: v as Settings['captionTone'] })}
              >
                <SelectTrigger className="h-8 text-2xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CAPTION_TONES.map((t) => (
                    <SelectItem key={t} value={t}>
                      {t}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </label>
            <label className="space-y-1 text-2xs text-muted-foreground">
              Hashtags
              <Input
                type="number"
                min={0}
                max={10}
                value={opt?.captionHashtagCount ?? 0}
                onChange={(e) => void option({ captionHashtagCount: Number(e.target.value) })}
                className="h-8 text-2xs"
              />
            </label>
          </div>
          <label className="flex items-center gap-1 text-2xs">
            <input
              type="checkbox"
              checked={opt?.captionCta ?? true}
              onChange={(e) => void option({ captionCta: e.target.checked })}
            />{' '}
            Natural call to action
          </label>
          <label className="block space-y-1 text-2xs text-muted-foreground">
            Emojis
            <Select
              value={opt?.captionEmojis ?? 'light'}
              onValueChange={(v) => void option({ captionEmojis: v as Settings['captionEmojis'] })}
            >
              <SelectTrigger className="h-8 text-2xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="light">Light (max 2)</SelectItem>
                <SelectItem value="none">None</SelectItem>
              </SelectContent>
            </Select>
          </label>
          <label className="block space-y-1 text-2xs text-muted-foreground">
            Language
            <Input
              value={opt?.captionLanguage ?? 'auto'}
              onChange={(e) => void option({ captionLanguage: e.target.value })}
              className="h-8 text-2xs"
            />
          </label>
          <label className="block space-y-1 text-2xs text-muted-foreground">
            Extra instructions
            <textarea
              value={opt?.captionExtraInstructions ?? ''}
              onChange={(e) => void option({ captionExtraInstructions: e.target.value })}
              rows={3}
              className={fieldCls()}
            />
          </label>
          <Button
            className="w-full gap-2"
            disabled={!selected || generating}
            onClick={() => {
              if (selected) void attemptGenerate([selected.clipId])
            }}
          >
            {generating ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <Wand2 className="size-3.5" />
            )}{' '}
            Generate captions
          </Button>
        </Card>

        <Card className="min-h-[420px]">
          {selected && record ? (
            <div>
              <div className="flex flex-wrap items-center gap-2 border-b border-border/50 px-3 py-2">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-2xs font-semibold">{selected.topic}</div>
                  <div className="text-2xs text-muted-foreground">
                    {record.model} · ${(record.costUsd ?? 0).toFixed(4)} total
                  </div>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8 gap-1 text-2xs"
                  onClick={() => void attemptGenerate([selected.clipId])}
                >
                  <RefreshCw className="size-3" /> Regenerate all
                </Button>
                <select
                  className="h-8 rounded-md border border-border/60 bg-background/40 px-1 text-2xs"
                  defaultValue=""
                  onChange={(e) => {
                    const i = Number(e.target.value)
                    if (Number.isInteger(i)) void restore(selected.clipId, i)
                    e.target.value = ''
                  }}
                >
                  <option value="" disabled>
                    History ({record.history.length})
                  </option>
                  {record.history.map((h, i) => (
                    <option key={`${h.at}-${i}`} value={i}>
                      {new Date(h.at).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit'
                      })}{' '}
                      · {h.reason}
                    </option>
                  ))}
                </select>
              </div>
              {record.warnings.length > 0 && (
                <div className="flex flex-wrap gap-1 border-b border-border/40 px-3 py-1.5">
                  {record.warnings.map((w) => (
                    <span
                      key={w}
                      className="rounded-full bg-[rgba(255,196,0,0.12)] px-2 py-0.5 text-2xs text-[var(--warning)]"
                    >
                      {w}
                    </span>
                  ))}
                </div>
              )}
              <Tabs value={active} onValueChange={(v) => setPlatform(v as CaptionPlatform)}>
                <div className="border-b border-border/40 px-2 pt-2">
                  <TabsList className="w-full justify-start gap-0 bg-transparent p-0">
                    {platforms.map((key) => (
                      <TabsTrigger key={key} value={key} className="h-8 px-2 text-2xs">
                        {LABELS[key]}
                      </TabsTrigger>
                    ))}
                  </TabsList>
                </div>
                {platforms.map((key) => (
                  <TabsContent key={key} value={key} className="space-y-2 p-3">
                    {!draft[key] && (
                      <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-border/60 px-3 py-6 text-center text-2xs text-muted-foreground">
                        <span>This section was missing from the model response.</span>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-8 gap-1 text-2xs"
                          onClick={() =>
                            selected && void attemptGenerate([selected.clipId], false, key)
                          }
                        >
                          <RefreshCw className="size-3" /> Regenerate {LABELS[key]}
                        </Button>
                      </div>
                    )}
                    {key === 'youtube' && draft.youtube && (
                      <>
                        <label className="block text-2xs text-muted-foreground">
                          Title <Counter value={draft.youtube.title} limit={70} />
                          <CopyButton text={draft.youtube.title} />
                          <textarea
                            value={draft.youtube.title}
                            onChange={(e) =>
                              changeField({
                                ...draft,
                                youtube: { ...draft.youtube!, title: e.target.value }
                              })
                            }
                            rows={1}
                            className={fieldCls()}
                          />
                        </label>
                        <label className="block text-2xs text-muted-foreground">
                          Description <Counter value={draft.youtube.description} limit={5000} />
                          <CopyButton text={draft.youtube.description} />
                          <textarea
                            value={draft.youtube.description}
                            onChange={(e) =>
                              changeField({
                                ...draft,
                                youtube: { ...draft.youtube!, description: e.target.value }
                              })
                            }
                            rows={8}
                            className={fieldCls()}
                          />
                        </label>
                      </>
                    )}
                    {(key === 'instagram' || key === 'tiktok') && draft[key] && (
                      <>
                        <label className="block text-2xs text-muted-foreground">
                          Caption{' '}
                          <Counter
                            value={draft[key]!.caption}
                            limit={key === 'tiktok' ? 300 : 2200}
                          />
                          <CopyButton text={draft[key]!.caption} />
                          <textarea
                            value={draft[key]!.caption}
                            onChange={(e) =>
                              changeField({
                                ...draft,
                                [key]: { ...draft[key]!, caption: e.target.value }
                              })
                            }
                            rows={6}
                            className={fieldCls()}
                          />
                        </label>
                        <label className="block text-2xs text-muted-foreground">
                          Hashtags
                          <CopyButton text={draft[key]!.hashtags.join(' ')} />
                          <textarea
                            value={draft[key]!.hashtags.join(' ')}
                            onChange={(e) =>
                              changeField({
                                ...draft,
                                [key]: {
                                  ...draft[key]!,
                                  hashtags: e.target.value.split(/\s+/).filter(Boolean)
                                }
                              })
                            }
                            rows={2}
                            className={fieldCls()}
                          />
                        </label>
                      </>
                    )}
                    {(key === 'linkedin' || key === 'x') && draft[key] && (
                      <label className="block text-2xs text-muted-foreground">
                        Post <Counter value={draft[key]!.post} limit={key === 'x' ? 270 : 3000} />
                        <CopyButton text={draft[key]!.post} />
                        <textarea
                          value={draft[key]!.post}
                          onChange={(e) =>
                            changeField({
                              ...draft,
                              [key]: { ...draft[key]!, post: e.target.value }
                            })
                          }
                          rows={key === 'x' ? 4 : 9}
                          className={fieldCls()}
                        />
                      </label>
                    )}
                    <div className="flex flex-wrap gap-1">
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-8 gap-1 text-2xs"
                        onClick={() =>
                          void call(
                            window.api.system.copyText(platformClipboardText(draft, key))
                          ).then(() => toast.success('Copied'))
                        }
                      >
                        <Copy className="size-3" /> Copy all
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-8 gap-1 text-2xs"
                        onClick={() =>
                          selected && void attemptGenerate([selected.clipId], false, key)
                        }
                      >
                        <RefreshCw className="size-3" /> Regenerate {LABELS[key]}
                      </Button>
                    </div>
                  </TabsContent>
                ))}
              </Tabs>
            </div>
          ) : (
            <div className="flex min-h-[420px] flex-col items-center justify-center gap-2 p-6 text-center">
              <Sparkles className="size-6 text-muted-foreground/40" />
              <div className="text-2xs font-medium">No captions yet</div>
              <p className="max-w-[320px] text-2xs text-muted-foreground">
                Pick a clip and generate. Clips without exports are still allowed.
              </p>
            </div>
          )}
        </Card>
      </div>

      {project.steps.captions === 'done' && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[rgba(117,199,154,0.2)] bg-[rgba(117,199,154,0.06)] px-3 py-2 text-2xs text-[var(--success)]">
          <span>Captions are saved for this project.</span>
          <div className="flex items-center gap-1.5">
            <Button
              size="sm"
              variant="ghost"
              className="h-8 text-2xs"
              onClick={() => setActiveStep('studio')}
            >
              Back to Clip Studio
            </Button>
            <Button
              size="sm"
              className="h-8 gap-1.5 text-2xs"
              onClick={() => setActiveStep('export')}
            >
              Continue to Export <ArrowRight className="size-3.5" />
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}
