import { useEffect, useMemo, useRef, useState } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cpu,
  Download,
  FileText,
  FolderOpen,
  Loader2,
  Mic,
  Search,
  Trash2,
  Upload
} from 'lucide-react'
import { toast } from 'sonner'
import { STEP_NUMBERS, type StepStatus } from '@shared/project-steps'
import { formatShort } from '@shared/time'
import type { Project, TranscriptionOutput } from '@shared/ipc-contract'
import {
  WHISPER_LANGUAGES,
  WHISPER_MODELS,
  type WhisperLanguage,
  type WhisperModelInfo
} from '@shared/schemas/transcription'
import { resolveSelectedModel } from '@shared/whisper-state'
import { segmentLine } from '@shared/transcript'
import { call } from '@renderer/lib/api'
import { cn } from '@renderer/lib/utils'
import { useAppStore, type CurrentJob } from '@renderer/stores/app-store'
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
import { Progress } from '@renderer/components/ui/progress'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@renderer/components/ui/select'
import { Tooltip, TooltipContent, TooltipTrigger } from '@renderer/components/ui/tooltip'

interface TranscriptionStepProps {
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

function isRunning(job: CurrentJob | null): boolean {
  return Boolean(job && (job.status === 'running' || job.status === 'queued'))
}

function WhisperJobBanner({ job }: { job: CurrentJob }) {
  const cancelJob = useAppStore((state) => state.cancelJob)
  const setLogsOpen = useAppStore((state) => state.setLogsOpen)
  const running = isRunning(job)
  const failed = job.status === 'failed'
  const latest = job.logs.at(-1)?.line ?? 'Starting…'
  const label =
    job.type === 'whisper.install'
      ? 'Installing whisper.cpp'
      : job.type === 'whisper.transcribe'
        ? 'Transcribing'
        : `Downloading ${job.type.replace('whisper.model.', '')}`

  return (
    <Card
      className={cn(
        'flex flex-col gap-3 p-4',
        failed ? 'border-[rgba(239,107,107,0.3)] bg-[rgba(239,107,107,0.04)]' : 'border-border/60'
      )}
    >
      <div className="flex flex-wrap items-center gap-3">
        <span
          className={cn(
            'grid size-8 place-items-center rounded-full border',
            failed
              ? 'border-[rgba(239,107,107,0.25)] bg-[rgba(239,107,107,0.1)] text-[var(--danger)]'
              : 'border-primary/30 bg-[var(--accent-soft)] text-accent'
          )}
        >
          {running ? (
            <Loader2 className="size-4 animate-spin" />
          ) : failed ? (
            <AlertTriangle className="size-4" />
          ) : (
            <CheckCircle2 className="size-4" />
          )}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2 text-[12px] font-medium">
            {label}
            <Badge variant={failed ? 'danger' : job.status === 'queued' ? 'outline' : 'default'}>
              {job.status}
            </Badge>
            <span className="font-mono text-[10px] text-muted-foreground">
              {Math.round(job.progress * 100)}%
            </span>
          </div>
          <div
            className="mt-0.5 truncate font-mono text-[10px] text-muted-foreground"
            title={latest}
          >
            {job.error ?? latest}
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <Button
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-[10.5px]"
            onClick={() => setLogsOpen(true)}
          >
            Logs
          </Button>
          {running && (
            <Button
              variant="outline"
              size="sm"
              className="h-7 border-[rgba(239,107,107,0.3)] px-2.5 text-[10.5px] text-[var(--danger)]"
              onClick={() => void cancelJob()}
            >
              Cancel
            </Button>
          )}
        </div>
      </div>
      {running && <Progress value={job.progress * 100} className="h-1" />}
      {running && (
        <div className="max-h-24 overflow-auto rounded-lg border border-border/50 bg-background/40 px-3 py-2 font-mono text-[9px] leading-relaxed text-muted-foreground">
          {job.logs.slice(-6).map((entry, index) => (
            <div key={`${entry.at}-${index}`} className="truncate">
              {entry.line}
            </div>
          ))}
        </div>
      )}
    </Card>
  )
}

function ModelCard({
  model,
  selected,
  job,
  disabled,
  onSelect,
  onDownload,
  onDelete
}: {
  model: WhisperModelInfo
  selected: boolean
  job: CurrentJob | null
  disabled: boolean
  onSelect: () => void
  onDownload: () => void
  onDelete: () => void
}) {
  const downloading = job?.type === `whisper.model.${model.id}` && isRunning(job)
  const modelJobFailed = job?.type === `whisper.model.${model.id}` && job.status === 'failed'

  return (
    <div
      role="button"
      tabIndex={model.cached ? 0 : -1}
      onClick={() => {
        if (model.cached && !downloading) onSelect()
      }}
      onKeyDown={(event) => {
        if ((event.key === 'Enter' || event.key === ' ') && model.cached && !downloading) {
          event.preventDefault()
          onSelect()
        }
      }}
      className={cn(
        'relative flex min-h-[132px] flex-col rounded-2xl border p-3 text-left transition',
        selected
          ? 'border-primary/70 bg-[var(--accent-soft)] ring-1 ring-primary/50'
          : 'border-border/60 bg-background/25 hover:border-border hover:bg-background/40',
        model.cached ? 'cursor-pointer' : 'cursor-default'
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <span className="text-[13px] font-semibold">{model.label}</span>
          {model.recommended && (
            <Badge variant="success" className="px-1.5 py-0 text-[8.5px]">
              Recommended
            </Badge>
          )}
        </div>
        <span className="shrink-0 rounded-full border border-border/60 px-1.5 py-0.5 text-[9px] text-muted-foreground">
          {model.sizeLabel}
        </span>
      </div>
      <p className="mt-1 text-[10px] leading-relaxed text-muted-foreground">{model.description}</p>

      <div className="mt-auto pt-2.5">
        {downloading ? (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between font-mono text-[9px] text-accent">
              <span>{job?.status === 'queued' ? 'waiting…' : 'downloading'}</span>
              <span>{Math.round((job?.progress ?? 0) * 100)}%</span>
            </div>
            <Progress value={(job?.progress ?? 0) * 100} className="h-1" />
            <Button
              variant="ghost"
              size="sm"
              className="h-6 w-full text-[9.5px] text-[var(--danger)]"
              onClick={(event) => {
                event.stopPropagation()
                if (job) void useAppStore.getState().cancelJob()
              }}
            >
              Cancel download
            </Button>
          </div>
        ) : model.cached ? (
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1 rounded-full bg-[rgba(117,199,154,0.12)] px-2 py-0.5 text-[9px] font-medium text-[var(--success)]">
              <CheckCircle2 className="size-2.5" />
              Cached
            </span>
            <div className="flex items-center gap-1">
              {selected && <Check className="size-4 text-accent" />}
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    aria-label={`Delete ${model.label}`}
                    className="rounded-md p-1 text-muted-foreground/60 transition hover:bg-[rgba(239,107,107,0.08)] hover:text-[var(--danger)]"
                    onClick={(event) => {
                      event.stopPropagation()
                      onDelete()
                    }}
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </TooltipTrigger>
                <TooltipContent>Delete cached model</TooltipContent>
              </Tooltip>
            </div>
          </div>
        ) : modelJobFailed ? (
          <Button
            variant="outline"
            size="sm"
            className="h-7 w-full text-[10px] text-[var(--danger)]"
            disabled={disabled}
            onClick={(event) => {
              event.stopPropagation()
              onDownload()
            }}
          >
            <AlertTriangle className="size-3" />
            Disk / download failed
          </Button>
        ) : (
          <Button
            variant="outline"
            size="sm"
            className="h-7 w-full gap-1.5 text-[10px]"
            disabled={disabled}
            onClick={(event) => {
              event.stopPropagation()
              onDownload()
            }}
          >
            <Download className="size-3" />
            Download
          </Button>
        )}
      </div>
    </div>
  )
}

function HighlightedText({ text, query }: { text: string; query: string }) {
  if (!query) return <>{text}</>
  const index = text.toLowerCase().indexOf(query.toLowerCase())
  if (index < 0) return <>{text}</>
  return (
    <>
      {text.slice(0, index)}
      <mark className="rounded-sm bg-primary/30 px-0.5 text-foreground">
        {text.slice(index, index + query.length)}
      </mark>
      {text.slice(index + query.length)}
    </>
  )
}

function TranscriptionOutputPanel({
  output,
  onExport,
  onUpload,
  onRemove,
  onContinue
}: {
  output: TranscriptionOutput | null
  onExport: (format: 'txt' | 'srt') => void
  onUpload: (path: string) => void
  onRemove: () => void
  onContinue: () => void
}) {
  const fileRef = useRef<HTMLInputElement>(null)
  const parentRef = useRef<HTMLDivElement>(null)
  const [query, setQuery] = useState('')
  const [matchIndex, setMatchIndex] = useState(0)
  const [removeOpen, setRemoveOpen] = useState(false)
  const segments = useMemo(() => output?.segments ?? [], [output])
  const matches = useMemo(() => {
    const needle = query.trim().toLowerCase()
    if (!needle) return [] as number[]
    return segments
      .map((segment, index) => (segment.text.toLowerCase().includes(needle) ? index : -1))
      .filter((index) => index >= 0)
  }, [query, segments])
  // TanStack Virtual exposes non-memoizable functions; React Compiler intentionally skips this hook.
  // eslint-disable-next-line react-hooks/incompatible-library
  const virtualizer = useVirtualizer({
    count: segments.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 32,
    overscan: 12
  })

  useEffect(() => {
    setMatchIndex(0)
  }, [query])

  useEffect(() => {
    if (matches.length > 0)
      virtualizer.scrollToIndex(matches[Math.min(matchIndex, matches.length - 1)]!, {
        align: 'center'
      })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matchIndex, matches.join(',')])

  const moveMatch = (direction: 1 | -1): void => {
    if (matches.length === 0) return
    setMatchIndex((current) => (current + direction + matches.length) % matches.length)
  }

  const copyLine = async (line: string): Promise<void> => {
    await call(window.api.system.copyText(line))
    toast.success('Line copied')
  }

  return (
    <Card className="flex min-h-[430px] flex-col p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="flex items-center gap-2 text-[13px] font-semibold">
          <FileText className="size-4 text-accent" />
          Transcription Output
        </h2>
        {output?.origin && (
          <Badge variant={output.approximate ? 'warning' : 'secondary'}>
            {output.approximate
              ? 'Approximate timing'
              : output.origin === 'whisper'
                ? 'Whisper'
                : 'SRT'}
          </Badge>
        )}
        {output && output.wordsCount > 0 && (
          <span className="text-[10px] text-muted-foreground">
            {output.wordsCount} words · {segments.length} lines
          </span>
        )}
        {output?.metalLine && (
          <Badge variant="success" className="ml-auto gap-1">
            <Cpu className="size-3" />
            Metal ✓
          </Badge>
        )}
      </div>

      <div className="mt-3 flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search transcript…"
            spellCheck={false}
            className="h-8 w-full rounded-lg border border-input bg-background/40 pl-8 pr-16 text-[11px] outline-none transition placeholder:text-muted-foreground/60 focus:border-primary/60 focus:ring-2 focus:ring-ring/20"
          />
          {query && (
            <span className="absolute right-2 top-1/2 -translate-y-1/2 font-mono text-[9px] text-muted-foreground">
              {matches.length ? `${matchIndex + 1}/${matches.length}` : '0/0'}
            </span>
          )}
        </div>
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label="Previous match"
          disabled={matches.length === 0}
          onClick={() => moveMatch(-1)}
          className="text-muted-foreground"
        >
          <ChevronUp className="size-3.5" />
        </Button>
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label="Next match"
          disabled={matches.length === 0}
          onClick={() => moveMatch(1)}
          className="text-muted-foreground"
        >
          <ChevronDown className="size-3.5" />
        </Button>
      </div>

      <div
        ref={parentRef}
        className="mt-3 h-[286px] overflow-auto rounded-xl border border-border/50 bg-background/25 font-mono text-[11px]"
      >
        {segments.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 px-6 text-center">
            <Mic className="size-5 text-muted-foreground/50" />
            <p className="max-w-[320px] text-[11px] leading-relaxed text-muted-foreground">
              No transcript yet. Pick a cached model and run Whisper, or upload your own SRT.
            </p>
          </div>
        ) : (
          <div style={{ height: `${virtualizer.getTotalSize()}px`, position: 'relative' }}>
            {virtualizer.getVirtualItems().map((virtualRow) => {
              const segment = segments[virtualRow.index]
              if (!segment) return null
              const line = segmentLine(segment)
              return (
                <button
                  key={virtualRow.key}
                  type="button"
                  onClick={() => void copyLine(line)}
                  style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    width: '100%',
                    height: `${virtualRow.size}px`,
                    transform: `translateY(${virtualRow.start}px)`
                  }}
                  className="flex items-center gap-2 border-b border-border/20 px-3 text-left text-foreground/80 transition hover:bg-[var(--accent-softer)]"
                >
                  <span className="shrink-0 text-[9.5px] text-muted-foreground/60">
                    {virtualRow.index + 1}
                  </span>
                  <span className="truncate">
                    <span className="text-accent/80">
                      [{formatShort(segment.startMs)}–{formatShort(segment.endMs)}]
                    </span>{' '}
                    <HighlightedText text={segment.text} query={query} />
                  </span>
                </button>
              )
            })}
          </div>
        )}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        <Button
          variant="ghost"
          size="sm"
          className="h-7 gap-1 px-2 text-[10px]"
          disabled={segments.length === 0}
          onClick={() => onExport('txt')}
        >
          <FileText className="size-3" />
          Txt
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="h-7 gap-1 px-2 text-[10px]"
          disabled={segments.length === 0}
          onClick={() => onExport('srt')}
        >
          <FileText className="size-3" />
          Srt
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="h-7 gap-1 px-2 text-[10px]"
          onClick={() => fileRef.current?.click()}
        >
          <Upload className="size-3" />
          Upload
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="h-7 gap-1 px-2 text-[10px] text-[var(--danger)] hover:text-[var(--danger)]"
          disabled={segments.length === 0}
          onClick={() => setRemoveOpen(true)}
        >
          <Trash2 className="size-3" />
          Remove
        </Button>
        <Button
          size="sm"
          className="ml-auto h-7 gap-1 px-2.5 text-[10.5px]"
          disabled={segments.length === 0}
          onClick={onContinue}
        >
          → Clips JSON
          <ArrowRight className="size-3" />
        </Button>
        <input
          ref={fileRef}
          type="file"
          accept=".srt,text/plain"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0]
            if (file) {
              const path = window.api.files.getPathForFile(file)
              if (path) onUpload(path)
              else toast.error('Could not read that SRT path')
            }
            event.target.value = ''
          }}
        />
      </div>

      <Dialog open={removeOpen} onOpenChange={setRemoveOpen}>
        <DialogContent className="sm:max-w-[440px]">
          <DialogHeader>
            <DialogTitle>Remove transcript?</DialogTitle>
            <DialogDescription>
              Deletes this project’s transcript files and re-locks Clips JSON, Clip Studio and
              Captions.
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
                onRemove()
              }}
            >
              Remove transcript
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  )
}

export function TranscriptionStep({ project }: TranscriptionStepProps) {
  const settings = useAppStore((state) => state.settings)
  const whisperState = useAppStore((state) => state.whisperState)
  const output = useAppStore((state) => state.transcriptionOutput)
  const job = useAppStore((state) => state.currentJob)
  const refreshWhisperState = useAppStore((state) => state.refreshWhisperState)
  const refreshTranscriptionOutput = useAppStore((state) => state.refreshTranscriptionOutput)
  const installWhisper = useAppStore((state) => state.installWhisper)
  const downloadWhisperModel = useAppStore((state) => state.downloadWhisperModel)
  const deleteWhisperModel = useAppStore((state) => state.deleteWhisperModel)
  const selectWhisperModel = useAppStore((state) => state.selectWhisperModel)
  const setTranscriptionLanguage = useAppStore((state) => state.setTranscriptionLanguage)
  const startTranscription = useAppStore((state) => state.startTranscription)
  const uploadSrt = useAppStore((state) => state.uploadSrt)
  const removeTranscript = useAppStore((state) => state.removeTranscript)
  const exportTranscript = useAppStore((state) => state.exportTranscript)
  const openModelsFolder = useAppStore((state) => state.openModelsFolder)
  const cancelJob = useAppStore((state) => state.cancelJob)
  const setActiveStep = useAppStore((state) => state.setActiveStep)

  const [installOpen, setInstallOpen] = useState(false)

  const engine = whisperState?.engine
  const models = whisperState?.models ?? []
  const selected = whisperState
    ? resolveSelectedModel(whisperState.models, settings?.whisperModel ?? 'base')
    : null
  const transcribing = job?.type === 'whisper.transcribe' && isRunning(job)
  const installing = job?.type === 'whisper.install' && isRunning(job)
  const whisperJobRunning = Boolean(job?.type?.startsWith('whisper.') && isRunning(job))
  const stepStatus = project.steps.transcription
  const displayStatus: StepStatus = whisperJobRunning ? 'running' : stepStatus
  const selectedInfo = models.find((model) => model.id === selected)

  useEffect(() => {
    void refreshWhisperState()
    void refreshTranscriptionOutput(project.id)
  }, [project.id, refreshWhisperState, refreshTranscriptionOutput])

  useEffect(() => {
    if (!whisperState || !settings || selected === null) return
    if (selected !== settings.whisperModel) {
      void selectWhisperModel(selected)
    }
  }, [whisperState, settings, selected, selectWhisperModel])

  const start = async (): Promise<void> => {
    if (!selected) {
      toast.error('Download and select a Whisper model first')
      return
    }
    const started = await startTranscription(selected)
    if (started) toast.message(`Transcribing with ${selected}…`)
  }

  const handleUpload = async (path: string): Promise<void> => {
    const warnings = await uploadSrt(path)
    if (warnings && warnings.length > 0) {
      toast.warning('SRT timing was adjusted', {
        description: warnings.slice(0, 2).join(' ')
      })
    }
  }

  return (
    <div className="fade-up space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="rounded-full border border-border/70 bg-background/30 px-2.5 py-1 text-[9.5px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
              Step 0{STEP_NUMBERS.transcription} of 05
            </span>
            <span
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10.5px] font-medium',
                STATUS_CLASS[displayStatus]
              )}
            >
              {whisperJobRunning && <Loader2 className="size-3 animate-spin" />}
              {stepStatus === 'done' && !whisperJobRunning && <CheckCircle2 className="size-3" />}
              {whisperJobRunning ? STATUS_LABEL.running : STATUS_LABEL[stepStatus]}
            </span>
            <span className="rounded-full border border-border/60 px-2.5 py-1 text-[10px] text-muted-foreground">
              Phase 2
            </span>
            {project.transcription?.metalLine && (
              <Badge variant="success" className="gap-1">
                <Cpu className="size-3" />
                Metal ✓
              </Badge>
            )}
          </div>
          <h1 className="mt-3 text-[28px] font-semibold leading-tight tracking-[-0.02em] sm:text-[32px]">
            Turn speech into timed text
          </h1>
          <p className="mt-1.5 max-w-[680px] text-[13px] leading-relaxed text-muted-foreground">
            Whisper runs locally with Metal acceleration. Pick a cached model, choose the language,
            then transcribe or upload your own SRT.
          </p>
        </div>
        {stepStatus === 'done' && (
          <Button size="lg" className="gap-2" onClick={() => setActiveStep('clips')}>
            Continue to Clips JSON
            <ArrowRight className="size-4" />
          </Button>
        )}
      </div>

      {job && job.type.startsWith('whisper.') && (isRunning(job) || job.status === 'failed') && (
        <WhisperJobBanner job={job} />
      )}

      <div className="grid gap-5 xl:grid-cols-[440px_minmax(0,1fr)]">
        <div className="space-y-5">
          <Card
            className={cn(
              'p-4',
              !engine?.installed && 'border-primary/25 bg-[var(--accent-softer)]'
            )}
          >
            <div className="flex items-center gap-2">
              <span className="grid size-8 place-items-center rounded-xl border border-border/60 bg-muted/40 text-accent">
                <Cpu className="size-4" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 text-[12px] font-semibold">
                  Whisper engine
                  {engine?.installed ? (
                    <Badge variant="success">Ready</Badge>
                  ) : (
                    <Badge variant="warning">Not installed</Badge>
                  )}
                </div>
                <div className="truncate text-[10px] text-muted-foreground">
                  {engine
                    ? engine.installed
                      ? `whisper.cpp v${engine.version} · Metal build`
                      : `whisper.cpp v${engine.version} · builds locally (~500 MB)`
                    : 'Checking…'}
                </div>
              </div>
              {engine?.installed ? (
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 gap-1 px-2 text-[10px]"
                  onClick={() => void openModelsFolder()}
                >
                  <FolderOpen className="size-3" />
                  Models
                </Button>
              ) : (
                <Button
                  size="sm"
                  className="h-7 text-[10px]"
                  disabled={installing}
                  onClick={() => setInstallOpen(true)}
                >
                  {installing ? 'Installing…' : 'Install'}
                </Button>
              )}
            </div>
            {installing && <Progress value={(job?.progress ?? 0) * 100} className="mt-3 h-1" />}
          </Card>

          <Card className="p-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="flex items-center gap-2 text-[13px] font-semibold">
                  <Mic className="size-4 text-accent" />
                  Whisper Models
                </h2>
                <div className="mt-0.5 flex items-center gap-2 text-[10px] text-muted-foreground">
                  Selected:{' '}
                  <span className="font-medium text-foreground/90">
                    {selectedInfo?.label ?? 'none'}
                  </span>
                  {project.transcription?.metalLine && (
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <span className="flex items-center gap-0.5 rounded-full border border-[rgba(117,199,154,0.25)] bg-[rgba(117,199,154,0.1)] px-1.5 py-0.5 text-[8.5px] text-[var(--success)]">
                          <Cpu className="size-2.5" />
                          Metal ✓
                        </span>
                      </TooltipTrigger>
                      <TooltipContent className="max-w-[360px] font-mono text-[9px]">
                        {project.transcription.metalLine}
                      </TooltipContent>
                    </Tooltip>
                  )}
                </div>
              </div>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Open models folder"
                onClick={() => void openModelsFolder()}
                className="text-muted-foreground"
              >
                <FolderOpen className="size-4" />
              </Button>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2.5">
              {WHISPER_MODELS.map((definition) => {
                const info = models.find((model) => model.id === definition.id)
                if (!info) return null
                return (
                  <ModelCard
                    key={info.id}
                    model={info}
                    selected={selected === info.id}
                    job={job}
                    disabled={whisperJobRunning}
                    onSelect={() => void selectWhisperModel(info.id)}
                    onDownload={() => void downloadWhisperModel(info.id)}
                    onDelete={() => void deleteWhisperModel(info.id)}
                  />
                )
              })}
            </div>
            <p className="mt-3 text-[9.5px] leading-relaxed text-muted-foreground">
              Small is recommended on M1. Downloads stay on this Mac. Free disk is checked before
              every download.
            </p>
            <div className="mt-3 flex gap-2 border-t border-border/50 pt-3">
              {transcribing ? (
                <Button
                  variant="outline"
                  className="h-9 w-full gap-1.5 border-[rgba(239,107,107,0.3)] text-[var(--danger)]"
                  onClick={() => void cancelJob()}
                >
                  <Loader2 className="size-3.5 animate-spin" />
                  Cancel transcription
                </Button>
              ) : (
                <Button
                  className="h-9 w-full gap-1.5"
                  disabled={!engine?.installed || !selected || whisperJobRunning}
                  onClick={() => void start()}
                >
                  <Mic className="size-3.5" />
                  Start Transcribe
                </Button>
              )}
            </div>
          </Card>
        </div>

        <div className="space-y-5">
          <Card className="p-4">
            <div className="flex flex-wrap items-end gap-3">
              <div className="min-w-[180px] flex-1">
                <label className="text-[10px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
                  Language
                </label>
                <Select
                  value={project.transcriptionLanguage}
                  onValueChange={(value) => void setTranscriptionLanguage(value as WhisperLanguage)}
                >
                  <SelectTrigger className="mt-1.5 h-9">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {WHISPER_LANGUAGES.map((language) => (
                      <SelectItem key={language.code} value={language.code}>
                        {language.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="min-w-[160px] flex-1">
                <div className="text-[10px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
                  Model
                </div>
                <div className="mt-1.5 flex h-9 items-center rounded-xl border border-border/60 bg-background/30 px-3 text-[11px]">
                  {selectedInfo ? (
                    <span className="flex items-center gap-2">
                      <CheckCircle2 className="size-3.5 text-[var(--success)]" />
                      {selectedInfo.label} · {selectedInfo.sizeLabel}
                    </span>
                  ) : (
                    <span className="text-muted-foreground">Download a model first</span>
                  )}
                </div>
              </div>
            </div>
            <div className="mt-2.5 flex flex-wrap items-center gap-3 text-[9.5px] text-muted-foreground">
              <span className="flex items-center gap-1">
                <CheckCircle2 className="size-3 text-[var(--success)]" />
                16 kHz mono audio · deleted after success
              </span>
              <span>flash attention on</span>
              <span>4 threads</span>
              {project.transcription?.realtimeFactor ? (
                <span className="text-foreground/70">
                  {project.transcription.realtimeFactor}× realtime
                </span>
              ) : null}
            </div>
          </Card>

          <TranscriptionOutputPanel
            output={output}
            onExport={(format) => void exportTranscript(format)}
            onUpload={(path) => void handleUpload(path)}
            onRemove={() => void removeTranscript()}
            onContinue={() => setActiveStep('clips')}
          />
        </div>
      </div>

      <Dialog open={installOpen} onOpenChange={setInstallOpen}>
        <DialogContent className="sm:max-w-[480px]">
          <DialogHeader>
            <DialogTitle>Install Whisper engine?</DialogTitle>
            <DialogDescription>
              Builds whisper.cpp v{engine?.version ?? '1.9.6'} locally with Metal. Needs about 500
              MB of free space and may take a minute or two. Build logs stream into Job logs.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setInstallOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={() => {
                setInstallOpen(false)
                void installWhisper()
              }}
            >
              Build with Metal
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
