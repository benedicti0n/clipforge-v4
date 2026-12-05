import { useEffect, useRef, useState } from 'react'
import { ArrowDownToLine, Copy, Square, TerminalSquare, X } from 'lucide-react'
import { toast } from 'sonner'
import type { JobStatus } from '@shared/ipc-contract'
import { call } from '@renderer/lib/api'
import { cn } from '@renderer/lib/utils'
import { useAppStore } from '@renderer/stores/app-store'
import { Badge } from '@renderer/components/ui/badge'
import { Button } from '@renderer/components/ui/button'
import { Progress } from '@renderer/components/ui/progress'
import { Tooltip, TooltipContent, TooltipTrigger } from '@renderer/components/ui/tooltip'

const JOB_LABELS: Record<string, string> = {
  'demo.sleep': 'Demo · 10 second sleep',
  'source.download': 'Source · YouTube download',
  'source.upload': 'Source · local upload',
  'source.youtube': 'Source · YouTube download',
  'source.probe': 'Source · ffprobe',
  'ytdlp.install': 'yt-dlp · install',
  'ytdlp.update': 'yt-dlp · update',
  'whisper.install': 'Whisper · engine build',
  'whisper.transcribe': 'Whisper · transcription',
  'transcription.whisper': 'Transcription · whisper.cpp',
  'clips.llm': 'Clips · OpenRouter run',
  'studio.cut': 'Clip Studio · smart cut',
  'studio.export': 'Clip Studio · export',
  'captions.llm': 'Captions · OpenRouter run'
}

const STATUS_VARIANT: Record<JobStatus, 'default' | 'success' | 'danger' | 'warning' | 'outline'> =
  {
    queued: 'outline',
    running: 'default',
    done: 'success',
    failed: 'danger',
    cancelled: 'warning'
  }

function jobLabel(type: string): string {
  if (type.startsWith('whisper.model.')) {
    return `Whisper · ${type.slice('whisper.model.'.length)} model`
  }
  return JOB_LABELS[type] ?? type
}

function timeOf(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '--:--:--'
  return date.toLocaleTimeString(undefined, {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  })
}

export function LogsDrawer() {
  const job = useAppStore((state) => state.currentJob)
  const open = useAppStore((state) => state.logsOpen)
  const setLogsOpen = useAppStore((state) => state.setLogsOpen)
  const cancelJob = useAppStore((state) => state.cancelJob)

  const bodyRef = useRef<HTMLDivElement>(null)
  const [stick, setStick] = useState(true)

  useEffect(() => {
    if (!open || !stick || !bodyRef.current) return
    bodyRef.current.scrollTop = bodyRef.current.scrollHeight
  }, [job?.logs, open, stick])

  useEffect(() => {
    if (open && bodyRef.current) {
      bodyRef.current.scrollTop = bodyRef.current.scrollHeight
    }
  }, [open])

  if (!open) return null

  const running = job?.status === 'running' || job?.status === 'queued'
  const progressPercent = Math.round((job?.progress ?? 0) * 100)

  const copyLog = async (): Promise<void> => {
    const text =
      job && job.logs.length > 0
        ? job.logs.map((entry) => `[${timeOf(entry.at)}] ${entry.line}`).join('\n')
        : 'No job output yet.'
    await call(window.api.system.copyText(text))
    toast.success('Log copied to clipboard')
  }

  const handleScroll = (): void => {
    const element = bodyRef.current
    if (!element) return
    const distance = element.scrollHeight - element.scrollTop - element.clientHeight
    const atBottom = distance < 40
    if (atBottom !== stick) setStick(atBottom)
  }

  return (
    <div className="drawer-up fixed inset-x-4 bottom-4 z-40 flex h-[min(46vh,420px)] min-h-[260px] flex-col overflow-hidden rounded-2xl border border-border/70 bg-[var(--glass)] shadow-[0_30px_90px_-20px_rgba(0,0,0,0.7)] backdrop-blur-2xl">
      <div className="flex shrink-0 items-center gap-3 border-b border-border/60 px-4 py-3">
        <span className="grid size-8 place-items-center rounded-lg border border-border/60 bg-muted/40 text-accent">
          <TerminalSquare className="size-4" />
        </span>
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-[12px] font-semibold">Job console</span>
            {job && (
              <Badge variant={STATUS_VARIANT[job.status]} className="capitalize">
                {job.status}
              </Badge>
            )}
          </div>
          <div className="truncate text-[10px] text-muted-foreground">
            {job ? jobLabel(job.type) : 'No job yet — run the demo from Doctor'}
          </div>
        </div>

        <div className="ml-auto flex items-center gap-1">
          {job && (
            <span className="mr-2 font-mono text-[10px] text-muted-foreground">
              {progressPercent}%
            </span>
          )}
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="Stick to bottom"
                onClick={() => setStick((value) => !value)}
                className={cn(
                  'text-muted-foreground hover:text-foreground',
                  stick && 'bg-[var(--accent-soft)] text-accent hover:text-accent'
                )}
              >
                <ArrowDownToLine className="size-3.5" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>{stick ? 'Auto-scroll is on' : 'Auto-scroll is off'}</TooltipContent>
          </Tooltip>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="Copy log"
                onClick={() => void copyLog()}
                className="text-muted-foreground hover:text-foreground"
              >
                <Copy className="size-3.5" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Copy log</TooltipContent>
          </Tooltip>
          {running && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void cancelJob()}
              className="ml-1 h-7 gap-1.5 border-[rgba(239,107,107,0.3)] px-2.5 text-[10.5px] text-[var(--danger)] hover:text-[var(--danger)]"
            >
              <Square className="size-2.5 fill-current" />
              Cancel
            </Button>
          )}
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="Close logs"
            onClick={() => setLogsOpen(false)}
            className="ml-1 text-muted-foreground hover:text-foreground"
          >
            <X className="size-4" />
          </Button>
        </div>
      </div>

      {job && (
        <Progress
          value={progressPercent}
          className="h-[3px] shrink-0 rounded-none bg-transparent"
        />
      )}

      <div
        ref={bodyRef}
        onScroll={handleScroll}
        className="min-h-0 flex-1 overflow-y-auto px-4 py-3 font-mono text-[11px] leading-[1.75] select-text"
      >
        {!job || job.logs.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-center">
            <TerminalSquare className="size-5 text-muted-foreground/50" />
            <p className="max-w-[320px] text-[11px] leading-relaxed text-muted-foreground">
              {job
                ? 'Waiting for the job to write its first line…'
                : 'No job output yet. Open Doctor and run the 10-second demo job to watch logs stream and test cancel.'}
            </p>
          </div>
        ) : (
          <div className="space-y-0.5">
            {job.logs.map((entry, index) => (
              <div key={`${entry.at}-${index}`} className="flex gap-3">
                <span className="shrink-0 text-muted-foreground/50">{timeOf(entry.at)}</span>
                <span
                  className={cn(
                    'whitespace-pre-wrap break-all text-foreground/85',
                    entry.line.startsWith('[error]') && 'text-[var(--danger)]',
                    entry.line.startsWith('[demo]') && 'text-foreground/75'
                  )}
                >
                  {entry.line}
                </span>
              </div>
            ))}
            {running && (
              <div className="flex items-center gap-2 pt-1.5 text-[10px] text-accent">
                <span className="soft-pulse size-1.5 rounded-full bg-accent" />
                streaming…
              </div>
            )}
          </div>
        )}
      </div>

      {job?.error && (
        <div className="shrink-0 border-t border-[rgba(239,107,107,0.2)] bg-[rgba(239,107,107,0.06)] px-4 py-2 font-mono text-[10px] text-[var(--danger)]">
          {job.error}
        </div>
      )}
    </div>
  )
}
