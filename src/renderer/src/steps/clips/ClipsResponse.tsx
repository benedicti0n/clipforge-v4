import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import {
  AlertTriangle,
  ArrowRight,
  Download,
  FileJson,
  Loader2,
  RefreshCw,
  Trash2,
  Upload
} from 'lucide-react'
import { toast } from 'sonner'
import { formatShort, parseTimestamp } from '@shared/time'
import { isNearBottom } from '@shared/ui/scroll'
import type { ClipsState, Project, PromptBucket } from '@shared/ipc-contract'
import { call } from '@renderer/lib/api'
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
import { Tooltip, TooltipContent, TooltipTrigger } from '@renderer/components/ui/tooltip'

interface ClipsResponseProps {
  project: Project
}

type SortKey = 'index' | 'start' | 'duration' | 'topic' | 'virality' | 'value' | 'type' | 'viewer'

function durationMs(start: string, end: string): number {
  try {
    return Math.max(0, parseTimestamp(end) - parseTimestamp(start))
  } catch {
    return 0
  }
}

function fitBucket(clip: { startTime: string; endTime: string }, bucket: PromptBucket): boolean {
  const ms = durationMs(clip.startTime, clip.endTime)
  const tolerance = 10_000
  if (bucket === 'short') return ms >= 120_000 - tolerance && ms <= 300_000 + tolerance
  if (bucket === 'medium') return ms >= 300_000 - tolerance && ms <= 600_000 + tolerance
  return ms >= 600_000 - tolerance
}

function ClipEditDialog({
  clipsState,
  index,
  onClose
}: {
  clipsState: ClipsState
  index: number
  onClose: () => void
}) {
  const updateClip = useAppStore((state) => state.updateClip)
  const clip = clipsState.clips[index]!
  const original = clipsState.meta.items[index]?.original
  const [form, setForm] = useState({
    startTime: clip.startTime,
    endTime: clip.endTime,
    topic: clip.topic,
    contentType: clip.contentType,
    viewerValue: clip.viewerValue,
    viralityScore: clip.viralityScore,
    valueScore: clip.valueScore
  })
  const [busy, setBusy] = useState(false)

  const save = async (): Promise<void> => {
    setBusy(true)
    const ok = await updateClip(index, form)
    setBusy(false)
    if (ok) onClose()
  }

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent
        className="left-auto right-0 top-0 h-screen w-[min(560px,100vw)] max-w-none translate-x-0 translate-y-0 overflow-y-auto rounded-none border-y-0 border-r-0 sm:rounded-l-2xl"
        aria-describedby={undefined}
      >
        <DialogHeader>
          <DialogTitle>Edit clip {index + 1}</DialogTitle>
          <DialogDescription>
            Saving re-snaps this range to word boundaries and re-extracts the exact transcript text.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1 text-2xs text-muted-foreground">
            Start time
            <Input
              value={form.startTime}
              onChange={(event) => setForm({ ...form, startTime: event.target.value })}
              className="font-mono text-2xs"
            />
          </label>
          <label className="space-y-1 text-2xs text-muted-foreground">
            End time
            <Input
              value={form.endTime}
              onChange={(event) => setForm({ ...form, endTime: event.target.value })}
              className="font-mono text-2xs"
            />
          </label>
          <label className="space-y-1 text-2xs text-muted-foreground sm:col-span-2">
            Topic
            <Input
              value={form.topic}
              onChange={(event) => setForm({ ...form, topic: event.target.value })}
            />
          </label>
          <label className="space-y-1 text-2xs text-muted-foreground">
            Content type
            <Input
              value={form.contentType}
              onChange={(event) => setForm({ ...form, contentType: event.target.value })}
            />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1 text-2xs text-muted-foreground">
              Virality
              <Input
                type="number"
                min={1}
                max={10}
                value={form.viralityScore}
                onChange={(event) =>
                  setForm({ ...form, viralityScore: Number(event.target.value) })
                }
              />
            </label>
            <label className="space-y-1 text-2xs text-muted-foreground">
              Value
              <Input
                type="number"
                min={1}
                max={10}
                value={form.valueScore}
                onChange={(event) => setForm({ ...form, valueScore: Number(event.target.value) })}
              />
            </label>
          </div>
          <label className="space-y-1 text-2xs text-muted-foreground sm:col-span-2">
            Viewer value
            <textarea
              value={form.viewerValue}
              onChange={(event) => setForm({ ...form, viewerValue: event.target.value })}
              rows={3}
              className="w-full rounded-xl border border-input bg-background/40 px-3 py-2 text-2xs outline-none focus:border-primary/60 focus:ring-2 focus:ring-ring/20"
            />
          </label>
          <div className="rounded-xl border border-border/50 bg-background/25 p-3 text-2xs leading-relaxed text-muted-foreground sm:col-span-2">
            <div className="mb-1 font-medium text-foreground/80">Exact transcript text</div>
            {clip.transcriptionPart}
          </div>
          {original && (
            <details className="rounded-xl border border-border/50 bg-background/25 p-3 text-2xs leading-relaxed text-muted-foreground sm:col-span-2">
              <summary className="cursor-pointer font-medium text-foreground/80">
                Original model output
              </summary>
              <div className="mt-2 font-mono text-2xs text-accent/80">
                {original.startTime} → {original.endTime}
              </div>
              <p className="mt-1">{original.transcriptionPart}</p>
            </details>
          )}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => void save()} disabled={busy}>
            {busy ? 'Saving…' : 'Save clip'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function TranscriptDrawer({
  open,
  onClose,
  project
}: {
  open: boolean
  onClose: () => void
  project: Project
}) {
  const output = useAppStore((state) => state.transcriptionOutput)
  const refreshTranscriptionOutput = useAppStore((state) => state.refreshTranscriptionOutput)
  const [search, setSearch] = useState('')
  const scrollRef = useRef<HTMLDivElement>(null)
  const segments = useMemo(
    () =>
      (output?.segments ?? []).filter((segment) =>
        search ? segment.text.toLowerCase().includes(search.toLowerCase()) : true
      ),
    [output, search]
  )
  // TanStack Virtual exposes non-memoizable functions; React Compiler intentionally skips this hook.
  // eslint-disable-next-line react-hooks/incompatible-library
  const virtualizer = useVirtualizer({
    count: segments.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 30,
    overscan: 10
  })

  useEffect(() => {
    if (open) void refreshTranscriptionOutput(project.id)
  }, [open, project.id, refreshTranscriptionOutput])

  if (!open) return null

  const copy = async (line: string): Promise<void> => {
    await call(window.api.system.copyText(line))
    toast.success('Timestamp copied')
  }

  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next) onClose()
        else void refreshTranscriptionOutput(project.id)
      }}
    >
      <DialogContent className="flex h-[70vh] max-w-4xl flex-col">
        <DialogHeader>
          <DialogTitle>Transcript · {project.name}</DialogTitle>
          <DialogDescription>Click any line to copy its timestamp and text.</DialogDescription>
        </DialogHeader>
        <input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search transcript…"
          className="h-8 rounded-lg border border-input bg-background/40 px-3 text-2xs outline-none focus:border-primary/60"
        />
        <div
          ref={scrollRef}
          className="min-h-0 flex-1 overflow-auto rounded-xl border border-border/50 bg-background/25 font-mono text-2xs"
        >
          {segments.length === 0 ? (
            <div className="flex h-full items-center justify-center text-muted-foreground">
              No transcript lines.
            </div>
          ) : (
            <div style={{ height: `${virtualizer.getTotalSize()}px`, position: 'relative' }}>
              {virtualizer.getVirtualItems().map((row) => {
                const segment = segments[row.index]!
                const line = `[${formatShort(segment.startMs)}–${formatShort(segment.endMs)}] ${segment.text}`
                return (
                  <button
                    key={row.key}
                    type="button"
                    onClick={() => void copy(line)}
                    style={{
                      position: 'absolute',
                      top: 0,
                      left: 0,
                      width: '100%',
                      height: `${row.size}px`,
                      transform: `translateY(${row.start}px)`
                    }}
                    className="border-b border-border/20 px-3 text-left hover:bg-[var(--accent-softer)]"
                  >
                    <span className="text-accent/80">
                      [{formatShort(segment.startMs)}–{formatShort(segment.endMs)}]
                    </span>{' '}
                    <span className="text-foreground/80">{segment.text}</span>
                  </button>
                )
              })}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}

export function ClipsResponse({ project }: ClipsResponseProps) {
  const clipsState = useAppStore((state) => state.clipsState)
  const clipsRaw = useAppStore((state) => state.clipsRaw)
  const clipsReasoning = useAppStore((state) => state.clipsReasoning)
  const streaming = useAppStore((state) => state.clipsStreaming)
  const finishReason = useAppStore((state) => state.clipsFinishReason)
  const currentRunId = useAppStore((state) => state.currentClipsRunId)
  const job = useAppStore((state) => state.currentJob)
  const cancelJob = useAppStore((state) => state.cancelJob)
  const setActiveStep = useAppStore((state) => state.setActiveStep)
  const setClipSelection = useAppStore((state) => state.setClipSelection)
  const exportClips = useAppStore((state) => state.exportClips)
  const uploadClipsJson = useAppStore((state) => state.uploadClipsJson)
  const removeClips = useAppStore((state) => state.removeClips)
  const fixupClipsRun = useAppStore((state) => state.fixupClipsRun)
  const continueClipsRun = useAppStore((state) => state.continueClipsRun)

  const [view, setView] = useState<'clips' | 'raw'>('clips')
  const [editing, setEditing] = useState<number | null>(null)
  const [removeOpen, setRemoveOpen] = useState(false)
  const [transcriptOpen, setTranscriptOpen] = useState(false)
  const [sort, setSort] = useState<{ key: SortKey; direction: 1 | -1 }>({
    key: 'index',
    direction: 1
  })
  const [typeFilter, setTypeFilter] = useState('all')
  const [minVirality, setMinVirality] = useState(0)
  const [minValue, setMinValue] = useState(0)
  const [fitOnly, setFitOnly] = useState(false)
  const [focusIndex, setFocusIndex] = useState(0)
  const [autoScroll, setAutoScroll] = useState(true)
  const rawRef = useRef<HTMLDivElement>(null)
  const uploadRef = useRef<HTMLInputElement>(null)
  const bucket = clipsState?.run?.bucket ?? 'short'
  const clips = useMemo(() => clipsState?.clips ?? [], [clipsState])
  const meta = useMemo(() => clipsState?.meta.items ?? [], [clipsState])
  const selectedCount = meta.filter((item) => item.selected).length
  const currentJobFailed = job?.type === 'clips.llm' && job.status === 'failed'
  const emptyRun =
    !streaming &&
    !currentJobFailed &&
    clips.length === 0 &&
    clipsState?.run !== null &&
    clipsState?.run !== undefined
  const canContinue = finishReason === 'length' || clipsState?.run?.finishReason === 'length'

  const types = useMemo(() => [...new Set(clips.map((clip) => clip.contentType))], [clips])
  const visible = useMemo(() => {
    const indexed = clips.map((clip, index) => ({ clip, index }))
    const filtered = indexed.filter(({ clip }) => {
      if (typeFilter !== 'all' && clip.contentType !== typeFilter) return false
      if (clip.viralityScore < minVirality || clip.valueScore < minValue) return false
      if (fitOnly && !fitBucket(clip, bucket)) return false
      return true
    })
    return filtered.sort((left, right) => {
      const a = left.clip
      const b = right.clip
      const result =
        sort.key === 'index'
          ? left.index - right.index
          : sort.key === 'start'
            ? parseTimestamp(a.startTime) - parseTimestamp(b.startTime)
            : sort.key === 'duration'
              ? durationMs(a.startTime, a.endTime) - durationMs(b.startTime, b.endTime)
              : sort.key === 'virality'
                ? a.viralityScore - b.viralityScore
                : sort.key === 'value'
                  ? a.valueScore - b.valueScore
                  : sort.key === 'topic'
                    ? a.topic.localeCompare(b.topic)
                    : sort.key === 'viewer'
                      ? a.viewerValue.localeCompare(b.viewerValue)
                      : a.contentType.localeCompare(b.contentType)
      return result * sort.direction
    })
  }, [clips, typeFilter, minVirality, minValue, fitOnly, bucket, sort])

  const setSortKey = (key: SortKey): void => {
    setSort((current) =>
      current.key === key
        ? { key, direction: current.direction === 1 ? -1 : 1 }
        : { key, direction: 1 }
    )
  }

  const toggleSelected = (index: number): void => {
    const current = new Set(meta.flatMap((item, itemIndex) => (item.selected ? [itemIndex] : [])))
    if (current.has(index)) current.delete(index)
    else current.add(index)
    void setClipSelection([...current])
  }

  const selectAll = (): void => void setClipSelection(clips.map((_, index) => index))
  const selectNone = (): void => void setClipSelection([])
  const selectTop = (): void => {
    const top = clips
      .map((clip, index) => ({ clip, index }))
      .sort(
        (a, b) =>
          b.clip.viralityScore + b.clip.valueScore - (a.clip.viralityScore + a.clip.valueScore)
      )
      .slice(0, 5)
      .map((entry) => entry.index)
    void setClipSelection(top)
  }

  const handleKeyDown = (event: KeyboardEvent): void => {
    if (visible.length === 0) return
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setFocusIndex((index) => Math.min(visible.length - 1, index + 1))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setFocusIndex((index) => Math.max(0, index - 1))
    } else if (event.key === ' ') {
      event.preventDefault()
      const row = visible[focusIndex]
      if (row) toggleSelected(row.index)
    }
  }

  const raw = clipsRaw || clipsState?.run?.rawResponse || ''
  const reasoning = clipsReasoning || clipsState?.run?.reasoning || ''
  const showRaw = streaming || view === 'raw' || currentJobFailed

  useEffect(() => {
    if (!streaming || !autoScroll) return
    const element = rawRef.current
    if (element) element.scrollTop = element.scrollHeight
  }, [raw, streaming, autoScroll])

  return (
    <div className="flex min-h-0 flex-col gap-3">
      <Card className="flex flex-1 flex-col overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b border-border/50 px-4 py-3">
          <span className="font-mono text-2xs font-semibold text-accent">›_ Response</span>
          {streaming && (
            <Badge variant="default" className="gap-1">
              <Loader2 className="size-2.5 animate-spin" />
              streaming
            </Badge>
          )}
          {clips.length > 0 && (
            <div className="flex rounded-full border border-border/60 bg-background/30 p-0.5">
              <button
                type="button"
                onClick={() => setView('clips')}
                className={cn(
                  'rounded-full px-2.5 py-0.5 text-2xs',
                  view === 'clips' ? 'bg-card text-foreground' : 'text-muted-foreground'
                )}
              >
                Clips
              </button>
              <button
                type="button"
                onClick={() => setView('raw')}
                className={cn(
                  'rounded-full px-2.5 py-0.5 text-2xs',
                  view === 'raw' ? 'bg-card text-foreground' : 'text-muted-foreground'
                )}
              >
                Raw
              </button>
            </div>
          )}
          <Button
            variant="ghost"
            size="sm"
            className="ml-auto h-8 gap-1 text-2xs"
            onClick={() => setTranscriptOpen(true)}
          >
            View Transcript
          </Button>
          {streaming && (
            <Button
              variant="outline"
              size="sm"
              className="h-8 border-[rgba(239,107,107,0.3)] text-2xs text-[var(--danger)]"
              onClick={() => void cancelJob()}
            >
              Cancel
            </Button>
          )}
        </div>

        {showRaw ? (
          <div className="flex min-h-0 flex-1 flex-col">
            {reasoning && (
              <details className="border-b border-border/40 bg-background/25 px-4 py-2 text-2xs text-muted-foreground">
                <summary className="cursor-pointer">Reasoning ({reasoning.length} chars)</summary>
                <pre className="mt-2 max-h-32 overflow-auto whitespace-pre-wrap font-mono">
                  {reasoning}
                </pre>
              </details>
            )}
            <div className="relative h-[40vh] min-h-[240px] max-h-[520px] shrink-0 overflow-hidden border-b border-border/40">
              <div
                ref={rawRef}
                onScroll={(event) => {
                  const element = event.currentTarget
                  setAutoScroll(
                    isNearBottom(element.scrollHeight, element.scrollTop, element.clientHeight)
                  )
                }}
                className="h-full overflow-y-auto overflow-x-hidden p-4"
              >
                <pre className="whitespace-pre-wrap font-mono text-2xs leading-relaxed text-foreground/85 [overflow-wrap:anywhere]">
                  {raw || (streaming ? 'Waiting for the first token…' : 'No response yet.')}
                </pre>
              </div>
              {streaming && !autoScroll && (
                <Button
                  size="sm"
                  variant="outline"
                  className="absolute bottom-3 right-3 h-8 gap-1 text-2xs shadow-lg"
                  onClick={() => {
                    setAutoScroll(true)
                    const element = rawRef.current
                    if (element) element.scrollTop = element.scrollHeight
                  }}
                >
                  Jump to latest
                </Button>
              )}
            </div>
            {currentJobFailed && currentRunId && (
              <div className="flex items-center gap-2 border-t border-[rgba(239,107,107,0.2)] bg-[rgba(239,107,107,0.05)] px-3 py-2 text-2xs text-[var(--danger)]">
                <span className="min-w-0 flex-1 truncate">{job?.error ?? 'Validation failed'}</span>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-6 text-2xs"
                  onClick={() => void fixupClipsRun(currentRunId)}
                >
                  Retry with fix-up
                </Button>
              </div>
            )}
            {canContinue && currentRunId && !currentJobFailed && (
              <div className="flex items-center gap-2 border-t border-border/50 px-3 py-2 text-2xs text-[var(--warning)]">
                <span className="flex-1">The response hit its token limit.</span>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-6 text-2xs"
                  onClick={() => void continueClipsRun(currentRunId)}
                >
                  Continue
                </Button>
              </div>
            )}
          </div>
        ) : clips.length === 0 ? (
          <div className="flex min-h-[380px] flex-col items-center justify-center gap-2 px-6 text-center">
            <FileJson className="size-6 text-muted-foreground/50" />
            <p className="max-w-[420px] text-2xs leading-relaxed text-muted-foreground">
              {emptyRun
                ? 'No segment in this video met the bar for this length. Try another length bucket.'
                : 'Add an API key, choose a model and prompt, then send the transcript. Valid clips appear here as a table.'}
            </p>
            {currentJobFailed && (
              <div className="mt-2 flex flex-col items-center gap-2">
                <p className="max-w-[420px] text-2xs text-[var(--danger)]">
                  {job?.error ?? 'The response failed validation.'}
                </p>
                {currentRunId && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8 text-2xs"
                    onClick={() => void fixupClipsRun(currentRunId)}
                  >
                    <RefreshCw className="size-3" />
                    Retry with fix-up
                  </Button>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col">
            <div className="flex flex-wrap items-center gap-1.5 border-b border-border/40 px-3 py-2 text-2xs">
              <span className="text-muted-foreground">Sort:</span>
              {(
                [
                  ['index', '#'],
                  ['start', 'Start'],
                  ['duration', 'Duration'],
                  ['topic', 'Topic'],
                  ['virality', 'Virality'],
                  ['value', 'Value'],
                  ['type', 'Type'],
                  ['viewer', 'Viewer']
                ] as Array<[SortKey, string]>
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setSortKey(key)}
                  className={cn(
                    'rounded-full border px-2 py-0.5 transition',
                    sort.key === key
                      ? 'border-primary/40 bg-[var(--accent-soft)] text-accent'
                      : 'border-border/50 text-muted-foreground hover:text-foreground'
                  )}
                >
                  {label}
                  {sort.key === key ? (sort.direction === 1 ? ' ↑' : ' ↓') : ''}
                </button>
              ))}
              <select
                value={typeFilter}
                onChange={(event) => setTypeFilter(event.target.value)}
                className="ml-2 h-6 rounded-md border border-border/60 bg-background/40 px-1.5 text-2xs"
              >
                <option value="all">All types</option>
                {types.map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </select>
              <label className="ml-2 flex items-center gap-1 text-muted-foreground">
                V≥
                <input
                  type="number"
                  min={0}
                  max={10}
                  value={minVirality}
                  onChange={(event) => setMinVirality(Number(event.target.value))}
                  className="h-6 w-10 rounded border border-border/60 bg-background/40 px-1"
                />
              </label>
              <label className="flex items-center gap-1 text-muted-foreground">
                Val≥
                <input
                  type="number"
                  min={0}
                  max={10}
                  value={minValue}
                  onChange={(event) => setMinValue(Number(event.target.value))}
                  className="h-6 w-10 rounded border border-border/60 bg-background/40 px-1"
                />
              </label>
              <label className="flex items-center gap-1 text-muted-foreground">
                <input
                  type="checkbox"
                  checked={fitOnly}
                  onChange={(event) => setFitOnly(event.target.checked)}
                />
                Bucket fit
              </label>
              <span className="ml-auto flex items-center gap-1">
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-6 px-1.5 text-2xs"
                  onClick={selectAll}
                >
                  All
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-6 px-1.5 text-2xs"
                  onClick={selectNone}
                >
                  None
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-6 px-1.5 text-2xs"
                  onClick={selectTop}
                >
                  Top 5
                </Button>
                <span className="text-muted-foreground">{selectedCount} selected</span>
              </span>
            </div>

            <div
              tabIndex={0}
              onKeyDown={handleKeyDown}
              className="min-h-0 flex-1 overflow-auto outline-none"
            >
              <table className="w-full min-w-[840px] border-collapse text-2xs">
                <thead className="sticky top-0 z-10 bg-card text-left text-2xs uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="w-8 px-2 py-2"> </th>
                    <th className="w-7 px-1 py-2">#</th>
                    <th className="px-2 py-2">Start–End</th>
                    <th className="px-2 py-2">Dur</th>
                    <th className="px-2 py-2">Topic</th>
                    <th className="px-2 py-2">V</th>
                    <th className="px-2 py-2">Val</th>
                    <th className="px-2 py-2">Type</th>
                    <th className="px-2 py-2">Viewer value</th>
                    <th className="w-8 px-1 py-2"> </th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map(({ clip, index }, rowIndex) => {
                    const item = meta[index]
                    const warnings = item?.warnings ?? []
                    return (
                      <tr
                        key={index}
                        onClick={() => setEditing(index)}
                        className={cn(
                          'cursor-pointer border-t border-border/30 transition hover:bg-[var(--accent-softer)]',
                          rowIndex === focusIndex && 'bg-[var(--accent-softer)]'
                        )}
                      >
                        <td className="px-2 py-1.5" onClick={(event) => event.stopPropagation()}>
                          <input
                            type="checkbox"
                            checked={Boolean(item?.selected)}
                            onChange={() => toggleSelected(index)}
                          />
                        </td>
                        <td className="px-1 py-1.5 text-muted-foreground">{index + 1}</td>
                        <td className="whitespace-nowrap px-2 py-1.5 font-mono text-2xs">
                          {formatShort(parseTimestamp(clip.startTime))}–
                          {formatShort(parseTimestamp(clip.endTime))}
                        </td>
                        <td className="whitespace-nowrap px-2 py-1.5 font-mono text-2xs">
                          {formatShort(durationMs(clip.startTime, clip.endTime))}
                        </td>
                        <td className="max-w-[190px] truncate px-2 py-1.5">{clip.topic}</td>
                        <td className="px-2 py-1.5">
                          <Badge variant={clip.viralityScore >= 8 ? 'success' : 'secondary'}>
                            {clip.viralityScore}
                          </Badge>
                        </td>
                        <td className="px-2 py-1.5">
                          <Badge variant={clip.valueScore >= 8 ? 'success' : 'secondary'}>
                            {clip.valueScore}
                          </Badge>
                        </td>
                        <td className="px-2 py-1.5 text-muted-foreground">{clip.contentType}</td>
                        <td
                          className="max-w-[220px] truncate px-2 py-1.5 text-muted-foreground"
                          title={clip.viewerValue}
                        >
                          {clip.viewerValue}
                        </td>
                        <td className="px-1 py-1.5" onClick={(event) => event.stopPropagation()}>
                          {warnings.length > 0 && (
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <span className="inline-flex text-[var(--warning)]">
                                  <AlertTriangle className="size-3.5" />
                                </span>
                              </TooltipTrigger>
                              <TooltipContent className="max-w-[320px] text-2xs">
                                {warnings.map((warning) => (
                                  <div key={warning}>• {warning}</div>
                                ))}
                              </TooltipContent>
                            </Tooltip>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>

            {currentJobFailed && currentRunId && (
              <div className="flex items-center gap-2 border-t border-[rgba(239,107,107,0.2)] bg-[rgba(239,107,107,0.05)] px-3 py-2 text-2xs text-[var(--danger)]">
                <span className="min-w-0 flex-1 truncate">{job?.error ?? 'Validation failed'}</span>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-6 text-2xs"
                  onClick={() => void fixupClipsRun(currentRunId)}
                >
                  Retry with fix-up
                </Button>
              </div>
            )}
            {canContinue && currentRunId && (
              <div className="flex items-center gap-2 border-t border-border/50 px-3 py-2 text-2xs text-[var(--warning)]">
                <span className="flex-1">The response hit its token limit.</span>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-6 text-2xs"
                  onClick={() => void continueClipsRun(currentRunId)}
                >
                  Continue
                </Button>
              </div>
            )}
          </div>
        )}
      </Card>

      <div className="flex flex-wrap items-center gap-1.5">
        <Button
          variant="ghost"
          size="sm"
          className="h-8 gap-1 px-2 text-2xs"
          disabled={clips.length === 0}
          onClick={() => void exportClips()}
        >
          <Download className="size-3" />
          JSON
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="h-8 gap-1 px-2 text-2xs"
          onClick={() => uploadRef.current?.click()}
        >
          <Upload className="size-3" />
          Upload JSON
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="h-8 gap-1 px-2 text-2xs text-[var(--danger)] hover:text-[var(--danger)]"
          disabled={clips.length === 0}
          onClick={() => setRemoveOpen(true)}
        >
          <Trash2 className="size-3" />
          Remove
        </Button>
        <Button
          size="sm"
          className="ml-auto h-8 gap-1 px-2.5 text-2xs"
          disabled={clips.length === 0}
          onClick={() => setActiveStep('studio')}
        >
          → Clip Studio
          <ArrowRight className="size-3" />
        </Button>
        <input
          ref={uploadRef}
          type="file"
          accept=".json,application/json"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0]
            if (file) {
              const path = window.api.files.getPathForFile(file)
              if (path) void uploadClipsJson(path, bucket)
              else toast.error('Could not read that JSON path')
            }
            event.target.value = ''
          }}
        />
      </div>

      {editing !== null && clipsState && (
        <ClipEditDialog
          key={editing}
          clipsState={clipsState}
          index={editing}
          onClose={() => setEditing(null)}
        />
      )}

      <TranscriptDrawer
        open={transcriptOpen}
        onClose={() => setTranscriptOpen(false)}
        project={project}
      />

      <Dialog open={removeOpen} onOpenChange={setRemoveOpen}>
        <DialogContent className="sm:max-w-[440px]">
          <DialogHeader>
            <DialogTitle>Remove clips?</DialogTitle>
            <DialogDescription>
              Deletes clips.json and clips.meta.json, sets Clips JSON back to ready and re-locks
              Clip Studio and Captions. Run history is kept.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setRemoveOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                setRemoveOpen(false)
                void removeClips()
              }}
            >
              Remove clips
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
