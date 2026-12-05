import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  ArrowRight,
  Check,
  ChevronDown,
  FileText,
  KeyRound,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Star,
  Trash2,
  Upload
} from 'lucide-react'
import { toast } from 'sonner'
import { STEP_NUMBERS, type StepStatus } from '@shared/project-steps'
import type { OpenRouterModelInfo, Project, PromptBucket, PromptFile } from '@shared/ipc-contract'
import { BUCKET_DEFAULT_MAX_CLIPS, BUCKET_LABELS, PromptBucketSchema } from '@shared/clips/schema'
import { estimateTokens } from '@shared/clips/tokens'
import {
  budgetMessage,
  filterModelsByBudget,
  sortModels,
  type ModelSort
} from '@shared/openrouter/budget'
import { call } from '@renderer/lib/api'
import { errorMessage } from '@renderer/lib/format'
import { cn } from '@renderer/lib/utils'
import { useAppStore } from '@renderer/stores/app-store'
import { Badge } from '@renderer/components/ui/badge'
import { Button } from '@renderer/components/ui/button'
import { Card } from '@renderer/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@renderer/components/ui/dialog'
import { Input } from '@renderer/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@renderer/components/ui/select'
import { ClipsResponse } from './ClipsResponse'

interface ClipsStepProps {
  project: Project
}

const STATUS_CLASS: Record<StepStatus, string> = {
  locked: 'border-border text-muted-foreground',
  ready: 'border-border text-muted-foreground',
  running: 'border-primary/30 bg-[var(--accent-soft)] text-accent',
  done: 'border-[rgba(117,199,154,0.25)] bg-[rgba(117,199,154,0.12)] text-[var(--success)]',
  error: 'border-[rgba(239,107,107,0.25)] bg-[rgba(239,107,107,0.1)] text-[var(--danger)]'
}

const STATUS_LABEL: Record<StepStatus, string> = {
  locked: 'Locked',
  ready: 'Ready',
  running: 'Running',
  done: 'Done',
  error: 'Error'
}

function AddKeyDialog({ onClose }: { onClose: () => void }) {
  const addSecret = useAppStore((state) => state.addSecret)
  const [name, setName] = useState('')
  const [value, setValue] = useState('')
  const [busy, setBusy] = useState(false)
  const looksRight = value.startsWith('sk-or-')

  const save = async (): Promise<void> => {
    if (!name.trim() || !value.trim()) return
    setBusy(true)
    const ok = await addSecret(name.trim(), value.trim())
    setBusy(false)
    if (ok) onClose()
  }

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="sm:max-w-[460px]">
        <DialogHeader>
          <DialogTitle>Add OpenRouter key</DialogTitle>
          <DialogDescription>
            Stored encrypted with macOS safeStorage. The key value never reaches the renderer after
            saving.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <label className="space-y-1 text-[10px] text-muted-foreground">
            Key name
            <Input
              autoFocus
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="e.g. Personal OpenRouter"
            />
          </label>
          <label className="space-y-1 text-[10px] text-muted-foreground">
            API key
            <Input
              type="password"
              value={value}
              onChange={(event) => setValue(event.target.value)}
              placeholder="sk-or-v1-…"
              className="font-mono text-[11px]"
            />
            {value && !looksRight && (
              <span className="flex items-center gap-1 text-[9px] text-[var(--warning)]">
                <AlertTriangle className="size-2.5" />
                OpenRouter keys normally start with sk-or-. Saving anyway is allowed.
              </span>
            )}
          </label>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={!name.trim() || !value.trim() || busy} onClick={() => void save()}>
            {busy ? 'Saving…' : 'Save key'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function PromptEditorDialog({
  initial,
  onClose,
  onSaved
}: {
  initial: PromptFile
  onClose: () => void
  onSaved: (prompt: PromptFile) => void
}) {
  const saveCustomPrompt = useAppStore((state) => state.saveCustomPrompt)
  const [name, setName] = useState(initial.name)
  const [bucket, setBucket] = useState<PromptBucket>(initial.bucket)
  const [content, setContent] = useState(initial.content)
  const [busy, setBusy] = useState(false)

  const save = async (): Promise<void> => {
    if (!name.trim() || !content.trim()) return
    setBusy(true)
    const prompt = await saveCustomPrompt({
      id: initial.builtin ? null : initial.id,
      name: name.trim(),
      bucket,
      content
    })
    setBusy(false)
    if (prompt) onSaved(prompt)
  }

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="sm:max-w-[760px]">
        <DialogHeader>
          <DialogTitle>
            {initial.builtin ? 'Duplicate to custom prompt' : 'Edit custom prompt'}
          </DialogTitle>
          <DialogDescription>
            Built-ins stay read-only. The fixed output contract is always appended at request time.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-[1fr_180px]">
          <Input
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Prompt name"
          />
          <Select value={bucket} onValueChange={(value) => setBucket(value as PromptBucket)}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PromptBucketSchema.options.map((option) => (
                <SelectItem key={option} value={option}>
                  {BUCKET_LABELS[option]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <textarea
          value={content}
          onChange={(event) => setContent(event.target.value)}
          rows={16}
          spellCheck={false}
          className="w-full rounded-xl border border-input bg-background/40 p-3 font-mono text-[10.5px] leading-relaxed outline-none focus:border-primary/60 focus:ring-2 focus:ring-ring/20"
        />
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={busy || !name.trim() || !content.trim()} onClick={() => void save()}>
            {busy ? 'Saving…' : 'Save prompt'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function ModelPicker({
  models,
  modelId,
  loading,
  favorites,
  maxPromptPricePerM,
  onSelect,
  onFavorite,
  onRefresh
}: {
  models: OpenRouterModelInfo[]
  modelId: string | null
  loading: boolean
  favorites: string[]
  maxPromptPricePerM?: number
  onSelect: (model: OpenRouterModelInfo) => void
  onFavorite: (id: string) => void
  onRefresh: () => void
}) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [sort, setSort] = useState<ModelSort>('name')
  const [budgetOnly, setBudgetOnly] = useState(true)
  const limit = maxPromptPricePerM ?? 0.6
  const selected = models.find((model) => model.id === modelId) ?? null
  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase()
    const withinBudget = filterModelsByBudget(models, {
      maxPromptPricePerM: limit,
      favorites,
      currentModelId: modelId,
      budgetOnly
    })
    return sortModels(
      withinBudget.filter(
        (model) =>
          !needle ||
          model.name.toLowerCase().includes(needle) ||
          model.id.toLowerCase().includes(needle)
      ),
      { sort, favorites }
    )
  }, [models, search, sort, favorites, limit, modelId, budgetOnly])

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        className="flex h-9 w-full items-center gap-2 rounded-xl border border-input bg-background/40 px-3 text-left text-[11px] outline-none transition hover:border-border"
      >
        <span className="min-w-0 flex-1 truncate">
          {selected ? selected.name : loading ? 'Loading models…' : 'Choose a model'}
        </span>
        {selected?.supportsJsonMode && <Badge variant="outline">JSON</Badge>}
        <ChevronDown className="size-3.5 text-muted-foreground" />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div className="absolute left-0 right-0 top-10 z-40 rounded-xl border border-border/80 bg-popover p-2 shadow-2xl">
            <div className="flex gap-1.5">
              <div className="relative flex-1">
                <Search className="absolute left-2 top-1/2 size-3 -translate-y-1/2 text-muted-foreground" />
                <input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search name or id…"
                  className="h-7 w-full rounded-md border border-border/60 bg-background/40 pl-7 pr-2 text-[10px] outline-none"
                />
              </div>
              <select
                value={sort}
                onChange={(event) => setSort(event.target.value as ModelSort)}
                className="h-7 rounded-md border border-border/60 bg-background/40 px-1 text-[9px]"
              >
                <option value="name">Name</option>
                <option value="cheapest">Cheapest first</option>
                <option value="context">Context</option>
              </select>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="Refresh models"
                onClick={onRefresh}
              >
                <RefreshCw className={cn('size-3.5', loading && 'animate-spin')} />
              </Button>
            </div>
            <label className="mt-1.5 flex cursor-pointer items-center gap-1.5 px-1 text-[9px] text-muted-foreground">
              <input
                type="checkbox"
                checked={budgetOnly}
                onChange={(event) => setBudgetOnly(event.target.checked)}
                className="size-3 accent-[var(--primary)]"
              />
              Budget models only · prompt ≤ ${limit.toFixed(2)}/M (favorites and current always
              shown)
            </label>
            <div className="mt-1 max-h-[280px] overflow-auto">
              {filtered.length === 0 ? (
                <div className="px-2 py-4 text-center text-[10px] text-muted-foreground">
                  No models match. Turn off “Budget models only” to see the full list.
                </div>
              ) : (
                filtered.map((model) => (
                  <div
                    key={model.id}
                    className={cn(
                      'flex items-start gap-2 rounded-lg px-2 py-1.5 transition hover:bg-[var(--accent-soft)]',
                      model.id === modelId && 'bg-[var(--accent-soft)]'
                    )}
                  >
                    <button
                      type="button"
                      aria-label={favorites.includes(model.id) ? 'Unfavorite' : 'Favorite'}
                      onClick={() => onFavorite(model.id)}
                      className={cn(
                        'mt-0.5 text-muted-foreground transition hover:text-[var(--warning)]',
                        favorites.includes(model.id) && 'text-[var(--warning)]'
                      )}
                    >
                      <Star
                        className="size-3.5"
                        fill={favorites.includes(model.id) ? 'currentColor' : 'none'}
                      />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onSelect(model)
                        setOpen(false)
                      }}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-[11px] font-medium">{model.name}</span>
                        {model.supportsJsonMode && <Badge variant="outline">JSON</Badge>}
                        {model.id === modelId && <Check className="size-3 text-accent" />}
                      </div>
                      <div className="mt-0.5 flex gap-2 text-[9px] text-muted-foreground">
                        <span className="truncate">{model.id}</span>
                        <span>
                          ${model.promptPricePerMillion?.toFixed(2) ?? '?'}/M in · $
                          {model.completionPricePerMillion?.toFixed(2) ?? '?'}/M out
                        </span>
                      </div>
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </>
      )}
    </div>
  )
}

export function ClipsStep({ project }: ClipsStepProps) {
  const settings = useAppStore((state) => state.settings)
  const secrets = useAppStore((state) => state.secrets)
  const envKeyAvailable = useAppStore((state) => state.envKeyAvailable)
  const keyTest = useAppStore((state) => state.keyTest)
  const keyTesting = useAppStore((state) => state.keyTesting)
  const openrouterModels = useAppStore((state) => state.openrouterModels)
  const models = openrouterModels?.models ?? []
  const modelsLoading = useAppStore((state) => state.modelsLoading)
  const promptLibrary = useAppStore((state) => state.promptLibrary)
  const clipsState = useAppStore((state) => state.clipsState)
  const clipsEstimate = useAppStore((state) => state.clipsEstimate)
  const clipsStreaming = useAppStore((state) => state.clipsStreaming)
  const currentClipsRunId = useAppStore((state) => state.currentClipsRunId)
  const job = useAppStore((state) => state.currentJob)
  const transcriptionOutput = useAppStore((state) => state.transcriptionOutput)
  const refreshSecrets = useAppStore((state) => state.refreshSecrets)
  const refreshEnvKeyStatus = useAppStore((state) => state.refreshEnvKeyStatus)
  const refreshOpenRouterModels = useAppStore((state) => state.refreshOpenRouterModels)
  const refreshPromptLibrary = useAppStore((state) => state.refreshPromptLibrary)
  const refreshClipsState = useAppStore((state) => state.refreshClipsState)
  const refreshTranscriptionOutput = useAppStore((state) => state.refreshTranscriptionOutput)
  const removeSecret = useAppStore((state) => state.removeSecret)
  const setActiveSecret = useAppStore((state) => state.setActiveSecret)
  const testActiveKey = useAppStore((state) => state.testActiveKey)
  const importEnvKey = useAppStore((state) => state.importEnvKey)
  const toggleFavoriteModel = useAppStore((state) => state.toggleFavoriteModel)
  const estimateClips = useAppStore((state) => state.estimateClips)
  const startClipsRun = useAppStore((state) => state.startClipsRun)
  const selectClipsRun = useAppStore((state) => state.selectClipsRun)
  const deleteCustomPrompt = useAppStore((state) => state.deleteCustomPrompt)
  const importPrompt = useAppStore((state) => state.importPrompt)
  const cancelJob = useAppStore((state) => state.cancelJob)
  const setActiveStep = useAppStore((state) => state.setActiveStep)

  const [bucket, setBucket] = useState<PromptBucket>('short')
  const [promptId, setPromptId] = useState('')
  const [maxClips, setMaxClips] = useState(BUCKET_DEFAULT_MAX_CLIPS.short)
  const [modelId, setModelId] = useState<string | null>(null)
  const [addKeyOpen, setAddKeyOpen] = useState(false)
  const [promptEditor, setPromptEditor] = useState<PromptFile | null>(null)
  const [promptLoading, setPromptLoading] = useState(false)
  const [budgetBlocked, setBudgetBlocked] = useState<{
    costUsd: number
    limitUsd: number
  } | null>(null)
  const importPromptRef = useRef<HTMLInputElement>(null)

  const activeSecret = secrets.find((secret) => secret.active)
  const favorites = settings?.favoriteOpenRouterModels ?? []
  const promptsForBucket = (promptLibrary?.prompts ?? []).filter(
    (prompt) => prompt.bucket === bucket
  )
  const selectedPrompt =
    promptsForBucket.find((prompt) => prompt.id === promptId) ?? promptsForBucket[0] ?? null
  const effectiveModelId = modelId ?? settings?.openrouterModel ?? models[0]?.id ?? null
  const selectedModel = models.find((model) => model.id === effectiveModelId) ?? null
  const stepStatus = project.steps.clips
  const running = job?.type === 'clips.llm' && (job.status === 'running' || job.status === 'queued')
  const displayStatus: StepStatus = running ? 'running' : stepStatus
  const clipCount = clipsState?.clips.length ?? 0
  const transcriptSegments = transcriptionOutput?.segments ?? []

  useEffect(() => {
    void refreshSecrets()
    void refreshEnvKeyStatus()
    void refreshOpenRouterModels()
    void refreshPromptLibrary()
    void refreshClipsState(project.id)
    void refreshTranscriptionOutput(project.id)
  }, [
    project.id,
    refreshSecrets,
    refreshEnvKeyStatus,
    refreshOpenRouterModels,
    refreshPromptLibrary,
    refreshClipsState,
    refreshTranscriptionOutput
  ])

  useEffect(() => {
    if (!selectedPrompt || !selectedModel) return
    const timer = setTimeout(() => {
      void estimateClips({
        projectId: project.id,
        model: selectedModel.id,
        promptId: selectedPrompt.id,
        bucket,
        maxClips
      })
    }, 250)
    return () => clearTimeout(timer)
  }, [project.id, selectedPrompt, selectedModel, bucket, maxClips, estimateClips])

  const changeBucket = (value: PromptBucket): void => {
    setBucket(value)
    setPromptId('')
    setMaxClips(BUCKET_DEFAULT_MAX_CLIPS[value])
  }

  const openPromptEditor = async (): Promise<void> => {
    if (!selectedPrompt) return
    setPromptLoading(true)
    try {
      const prompt = await call(window.api.prompts.get(selectedPrompt.id))
      setPromptEditor(prompt)
    } catch (error) {
      toast.error(errorMessage(error))
    } finally {
      setPromptLoading(false)
    }
  }

  const send = async (allowOverBudget = false): Promise<void> => {
    if (!selectedModel || !selectedPrompt) {
      toast.error('Choose a model and prompt first')
      return
    }
    if (!activeSecret) {
      toast.error('Add an OpenRouter API key first')
      return
    }
    const limit = settings?.maxCostPerRequestUsd ?? 0.05
    if (
      !allowOverBudget &&
      clipsEstimate?.estimatedCostUsd !== null &&
      clipsEstimate?.estimatedCostUsd !== undefined &&
      clipsEstimate.estimatedCostUsd > limit
    ) {
      setBudgetBlocked({ costUsd: clipsEstimate.estimatedCostUsd, limitUsd: limit })
      return
    }
    setBudgetBlocked(null)
    const started = await startClipsRun({
      projectId: project.id,
      model: selectedModel.id,
      promptId: selectedPrompt.id,
      bucket,
      maxClips,
      allowOverBudget
    })
    if (started) toast.message(`Sending transcript to ${selectedModel.name}…`)
  }

  return (
    <div className="fade-up space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="rounded-full border border-border/70 bg-background/30 px-2.5 py-1 text-[9.5px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
              Step 0{STEP_NUMBERS.clips} of 05
            </span>
            <span
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10.5px] font-medium',
                STATUS_CLASS[displayStatus]
              )}
            >
              {running && <Loader2 className="size-3 animate-spin" />}
              {stepStatus === 'done' && !running && <Check className="size-3" />}
              {running ? STATUS_LABEL.running : STATUS_LABEL[stepStatus]}
            </span>
            <span className="rounded-full border border-border/60 px-2.5 py-1 text-[10px] text-muted-foreground">
              Phase 3
            </span>
            <span className="text-[10px] text-muted-foreground">
              {transcriptSegments.length} transcript lines · {clipCount} clip
              {clipCount === 1 ? '' : 's'}
            </span>
          </div>
          <h1 className="mt-3 text-[28px] font-semibold leading-tight tracking-[-0.02em] sm:text-[32px]">
            Find the moments worth clipping
          </h1>
          <p className="mt-1.5 max-w-[720px] text-[13px] leading-relaxed text-muted-foreground">
            Send the transcript to any OpenRouter model with a Bible prompt. The fixed nine-key JSON
            contract is always appended, then every clip is validated, word-snapped and stored
            locally.
          </p>
        </div>
        {stepStatus === 'done' && (
          <Button size="lg" className="gap-2" onClick={() => setActiveStep('studio')}>
            Continue to Clip Studio
            <ArrowRight className="size-4" />
          </Button>
        )}
      </div>

      <div className="grid gap-5 xl:grid-cols-[440px_minmax(0,1fr)]">
        <div className="space-y-4">
          <Card className="space-y-4 p-4">
            <div>
              <div className="flex items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-[12px] font-semibold">
                  <KeyRound className="size-3.5 text-accent" />
                  API Key
                </h2>
                <div className="flex items-center gap-1">
                  {activeSecret && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-7 gap-1 px-2 text-[10px]"
                      disabled={keyTesting}
                      onClick={() => void testActiveKey()}
                    >
                      {keyTesting ? (
                        <Loader2 className="size-3 animate-spin" />
                      ) : (
                        <RefreshCw className="size-3" />
                      )}
                      Test
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 gap-1 px-2 text-[10px]"
                    onClick={() => setAddKeyOpen(true)}
                  >
                    <Plus className="size-3" />
                    Add
                  </Button>
                  {activeSecret && (
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label="Delete active key"
                      className="text-muted-foreground hover:text-[var(--danger)]"
                      onClick={() => void removeSecret(activeSecret.name)}
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  )}
                </div>
              </div>
              {secrets.length === 0 ? (
                <div className="mt-2 flex flex-wrap items-center gap-2 text-[10px] text-muted-foreground">
                  No key yet. Add one, or install it from the environment if available.
                  {envKeyAvailable && (
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-7 text-[10px]"
                      onClick={() => void importEnvKey()}
                    >
                      Import from environment
                    </Button>
                  )}
                </div>
              ) : (
                <div className="mt-2 flex items-center gap-2">
                  <Select
                    value={activeSecret?.name ?? ''}
                    onValueChange={(name) => void setActiveSecret(name)}
                  >
                    <SelectTrigger className="h-8 flex-1 font-mono text-[10px]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {secrets.map((secret) => (
                        <SelectItem key={secret.name} value={secret.name}>
                          {secret.name} · ••••{secret.last4}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Badge variant="success">encrypted</Badge>
                </div>
              )}
              {keyTest && (
                <div className="mt-2 rounded-lg border border-[rgba(117,199,154,0.2)] bg-[rgba(117,199,154,0.06)] px-2.5 py-1.5 text-[9.5px] text-[var(--success)]">
                  {keyTest.label ?? 'Key works'}
                  {keyTest.limitUsd !== null &&
                    ` · $${(keyTest.usageUsd ?? 0).toFixed(3)} used / $${keyTest.limitUsd.toFixed(2)} limit`}
                  {keyTest.remainingUsd !== null &&
                    ` · $${keyTest.remainingUsd.toFixed(2)} remaining`}
                </div>
              )}
            </div>

            <div className="border-t border-border/50 pt-3">
              <div className="mb-1.5 flex items-center justify-between">
                <h2 className="text-[12px] font-semibold">Model</h2>
                <span className="text-[9px] text-muted-foreground">
                  {models.length} live models
                </span>
              </div>
              <ModelPicker
                models={models}
                modelId={effectiveModelId}
                loading={modelsLoading}
                favorites={favorites}
                maxPromptPricePerM={settings?.maxPromptPricePerM}
                onSelect={(model) => setModelId(model.id)}
                onFavorite={(id) => void toggleFavoriteModel(id)}
                onRefresh={() => void refreshOpenRouterModels(true)}
              />
              {selectedModel && (
                <div className="mt-1.5 text-[9.5px] leading-relaxed text-muted-foreground">
                  ${selectedModel.promptPricePerMillion?.toFixed(2) ?? '?'}/M in · $
                  {selectedModel.completionPricePerMillion?.toFixed(2) ?? '?'}/M out ·{' '}
                  {selectedModel.contextLength.toLocaleString()} ctx
                  {selectedModel.maxCompletionTokens
                    ? ` · max out ${selectedModel.maxCompletionTokens.toLocaleString()}`
                    : ''}
                  {selectedModel.supportsJsonMode ? ' · JSON mode' : ''}
                </div>
              )}
            </div>

            <div className="space-y-2 border-t border-border/50 pt-3">
              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1 text-[9.5px] text-muted-foreground">
                  Prompt genre
                  <Select
                    value={bucket}
                    onValueChange={(value) => changeBucket(value as PromptBucket)}
                  >
                    <SelectTrigger className="h-8 text-[10px]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {PromptBucketSchema.options.map((option) => (
                        <SelectItem key={option} value={option}>
                          {BUCKET_LABELS[option]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </label>
                <label className="space-y-1 text-[9.5px] text-muted-foreground">
                  Prompt version
                  <Select
                    value={selectedPrompt?.id ?? ''}
                    onValueChange={(value) => setPromptId(value)}
                  >
                    <SelectTrigger className="h-8 text-[10px]">
                      <SelectValue placeholder="No prompt" />
                    </SelectTrigger>
                    <SelectContent>
                      {promptsForBucket.map((prompt) => {
                        const latest = Math.max(
                          ...promptsForBucket
                            .filter((candidate) => candidate.builtin)
                            .map((candidate) => candidate.version)
                        )
                        return (
                          <SelectItem key={prompt.id} value={prompt.id}>
                            {prompt.name} · v{prompt.version}
                            {prompt.builtin && prompt.version === latest ? ' (Latest)' : ''}
                            {!prompt.builtin ? ' (custom)' : ''}
                          </SelectItem>
                        )
                      })}
                    </SelectContent>
                  </Select>
                </label>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  variant="outline"
                  size="sm"
                  className="h-7 gap-1 text-[9.5px]"
                  disabled={!selectedPrompt || promptLoading}
                  onClick={() => void openPromptEditor()}
                >
                  <FileText className="size-3" />
                  Custom
                </Button>
                {selectedPrompt && !selectedPrompt.builtin && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 gap-1 text-[9.5px]"
                    onClick={() => void openPromptEditor()}
                  >
                    Edit
                  </Button>
                )}
                {selectedPrompt && !selectedPrompt.builtin && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 gap-1 text-[9.5px] text-[var(--danger)]"
                    onClick={() => {
                      void deleteCustomPrompt(selectedPrompt.id).then((ok) => {
                        if (ok) setPromptId('')
                      })
                    }}
                  >
                    <Trash2 className="size-3" />
                    Delete
                  </Button>
                )}
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 gap-1 text-[9.5px]"
                  onClick={() => importPromptRef.current?.click()}
                >
                  <Upload className="size-3" />
                  Import
                </Button>
                <input
                  ref={importPromptRef}
                  type="file"
                  accept=".md,.txt,text/plain,text/markdown"
                  className="hidden"
                  onChange={(event) => {
                    const file = event.target.files?.[0]
                    if (file) {
                      const path = window.api.files.getPathForFile(file)
                      if (path) {
                        void importPrompt(path).then((prompt) => {
                          if (prompt) {
                            setBucket(prompt.bucket)
                            setPromptId(prompt.id)
                          }
                        })
                      }
                    }
                    event.target.value = ''
                  }}
                />
              </div>
              {promptLibrary && (
                <details className="rounded-lg border border-border/50 bg-background/25 px-2.5 py-2 text-[9.5px] text-muted-foreground">
                  <summary className="cursor-pointer select-none">
                    Output contract (always appended)
                  </summary>
                  <pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap font-mono text-[9px]">
                    {promptLibrary.contract}
                  </pre>
                </details>
              )}
            </div>

            <div className="grid grid-cols-[1fr_115px] gap-2 border-t border-border/50 pt-3">
              <label className="space-y-1 text-[9.5px] text-muted-foreground">
                Max clips
                <Input
                  type="number"
                  min={1}
                  max={50}
                  value={maxClips}
                  onChange={(event) => setMaxClips(Number(event.target.value))}
                  className="h-8"
                />
              </label>
              <div className="rounded-lg border border-border/50 bg-background/25 px-2.5 py-1.5 text-[9px] leading-relaxed text-muted-foreground">
                <div>
                  {clipsEstimate?.inputTokens.toLocaleString() ??
                    estimateTokens(
                      transcriptSegments.reduce((sum, segment) => sum + segment.text.length, 0)
                    ).toLocaleString()}{' '}
                  in tokens
                </div>
                <div>
                  {clipsEstimate?.estimatedCostUsd !== null &&
                  clipsEstimate?.estimatedCostUsd !== undefined
                    ? `~$${clipsEstimate.estimatedCostUsd.toFixed(4)}`
                    : 'cost unknown'}
                </div>
              </div>
            </div>
            {clipsEstimate?.warning && (
              <div className="flex items-start gap-1.5 rounded-lg border border-[rgba(239,107,107,0.25)] bg-[rgba(239,107,107,0.06)] px-2.5 py-2 text-[9.5px] leading-relaxed text-[var(--danger)]">
                <AlertTriangle className="mt-0.5 size-3 shrink-0" />
                {clipsEstimate.warning}
              </div>
            )}

            {clipsState && clipsState.runs.length > 0 && (
              <div className="space-y-1 border-t border-border/50 pt-3">
                <div className="text-[9.5px] text-muted-foreground">Run history</div>
                <Select
                  value={clipsState.runId ?? ''}
                  onValueChange={(value) => void selectClipsRun(value)}
                >
                  <SelectTrigger className="h-8 text-[9.5px]">
                    <SelectValue placeholder="Select a run" />
                  </SelectTrigger>
                  <SelectContent>
                    {clipsState.runs.map((run) => (
                      <SelectItem key={run.id} value={run.id} disabled={run.clipCount === 0}>
                        {new Date(run.createdAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit'
                        })}{' '}
                        · {run.modelName} · {run.bucket} · {run.clipCount} clips
                        {run.costUsd !== null ? ` · $${run.costUsd.toFixed(4)}` : ''}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            {budgetBlocked && (
              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-[rgba(239,107,107,0.25)] bg-[rgba(239,107,107,0.06)] px-2.5 py-2 text-[9.5px] leading-relaxed text-[var(--danger)]">
                <AlertTriangle className="size-3 shrink-0" />
                <span className="min-w-0 flex-1">
                  {budgetMessage(budgetBlocked.costUsd, budgetBlocked.limitUsd)}
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-6 text-[9px]"
                  onClick={() => void send(true)}
                >
                  Allow once
                </Button>
              </div>
            )}

            <div className="border-t border-border/50 pt-3">
              {running ? (
                <Button
                  variant="outline"
                  className="w-full gap-2 border-[rgba(239,107,107,0.3)] text-[var(--danger)]"
                  onClick={() => void cancelJob()}
                >
                  <Loader2 className="size-4 animate-spin" />
                  Cancel generation
                </Button>
              ) : (
                <Button
                  className="w-full gap-2"
                  disabled={!activeSecret || !selectedModel || !selectedPrompt || clipsStreaming}
                  onClick={() => void send()}
                >
                  Send to {selectedModel?.name ?? 'model'}
                  <ArrowRight className="size-4" />
                </Button>
              )}
              {selectedPrompt && (
                <div className="mt-1.5 text-center text-[9px] text-muted-foreground">
                  {selectedPrompt.name} · {maxClips} max
                </div>
              )}
              {currentClipsRunId && clipsStreaming && (
                <div className="mt-1 text-center text-[9px] text-accent">
                  run {currentClipsRunId}
                </div>
              )}
            </div>
          </Card>
        </div>

        <ClipsResponse project={project} />
      </div>

      {addKeyOpen && <AddKeyDialog onClose={() => setAddKeyOpen(false)} />}
      {promptEditor && (
        <PromptEditorDialog
          initial={promptEditor}
          onClose={() => setPromptEditor(null)}
          onSaved={(prompt) => {
            setPromptEditor(null)
            setBucket(prompt.bucket)
            setPromptId(prompt.id)
          }}
        />
      )}
    </div>
  )
}
