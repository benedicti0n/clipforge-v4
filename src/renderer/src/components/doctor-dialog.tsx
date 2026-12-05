import { useEffect } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  FolderOpen,
  Play,
  RefreshCw,
  Square,
  Stethoscope,
  TerminalSquare,
  XCircle
} from 'lucide-react'
import { toast } from 'sonner'
import type { DoctorCheck } from '@shared/ipc-contract'
import { call } from '@renderer/lib/api'
import { formatDateTime } from '@renderer/lib/format'
import { cn } from '@renderer/lib/utils'
import { useAppStore } from '@renderer/stores/app-store'
import { Badge } from '@renderer/components/ui/badge'
import { Button } from '@renderer/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from '@renderer/components/ui/dialog'
import { Progress } from '@renderer/components/ui/progress'
import { ScrollArea } from '@renderer/components/ui/scroll-area'

interface DoctorDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

const CHECK_STYLES: Record<
  DoctorCheck['status'],
  {
    icon: typeof CheckCircle2
    ring: string
    badge: 'success' | 'danger' | 'warning'
    label: string
  }
> = {
  ok: {
    icon: CheckCircle2,
    ring: 'border-[rgba(117,199,154,0.25)] bg-[rgba(117,199,154,0.1)] text-[var(--success)]',
    badge: 'success',
    label: 'Ready'
  },
  missing: {
    icon: XCircle,
    ring: 'border-[rgba(239,107,107,0.25)] bg-[rgba(239,107,107,0.08)] text-[var(--danger)]',
    badge: 'danger',
    label: 'Missing'
  },
  warning: {
    icon: AlertTriangle,
    ring: 'border-[rgba(229,181,103,0.25)] bg-[rgba(229,181,103,0.08)] text-[var(--warning)]',
    badge: 'warning',
    label: 'Attention'
  }
}

export function DoctorDialog({ open, onOpenChange }: DoctorDialogProps) {
  const appInfo = useAppStore((state) => state.appInfo)
  const report = useAppStore((state) => state.doctorReport)
  const loading = useAppStore((state) => state.doctorLoading)
  const runDoctor = useAppStore((state) => state.runDoctor)
  const job = useAppStore((state) => state.currentJob)
  const startDemoJob = useAppStore((state) => state.startDemoJob)
  const cancelJob = useAppStore((state) => state.cancelJob)

  useEffect(() => {
    if (open) void runDoctor()
  }, [open, runDoctor])

  const copyFix = async (command: string): Promise<void> => {
    try {
      await call(window.api.system.copyText(command))
      toast.success('Fix command copied')
    } catch {
      toast.error('Could not copy the command')
    }
  }

  const startDemo = async (): Promise<void> => {
    const ok = await startDemoJob()
    if (ok) onOpenChange(false)
  }

  const okCount = report?.checks.filter((check) => check.status === 'ok').length ?? 0
  const running = job?.status === 'running' || job?.status === 'queued'

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[660px]">
        <DialogHeader>
          <div className="mb-1 flex items-center gap-2.5">
            <span className="grid size-8 place-items-center rounded-xl border border-border/60 bg-muted/40 text-accent">
              <Stethoscope className="size-4" />
            </span>
            <DialogTitle>Doctor</DialogTitle>
            {report && (
              <Badge variant={okCount === report.checks.length ? 'success' : 'warning'}>
                {okCount}/{report.checks.length} ready
              </Badge>
            )}
          </div>
          <DialogDescription>
            Real checks run in the main process with the same short PATH a Finder-launched app gets.
            Install commands are copyable.
          </DialogDescription>
        </DialogHeader>

        {loading && !report ? (
          <div className="flex h-[280px] flex-col items-center justify-center gap-3 rounded-xl border border-border/50 bg-background/20">
            <RefreshCw className="size-5 animate-spin text-accent" />
            <div className="text-xs text-muted-foreground">Probing ffmpeg, yt-dlp and disk…</div>
          </div>
        ) : report ? (
          <ScrollArea type="always" className="h-[336px] pr-3">
            <div className="space-y-2">
              {report.checks.map((check) => {
                const style = CHECK_STYLES[check.status]
                const Icon = style.icon
                return (
                  <div
                    key={check.id}
                    className="rounded-xl border border-border/60 bg-background/25 p-3.5"
                  >
                    <div className="flex items-center gap-3">
                      <span
                        className={cn(
                          'grid size-7 shrink-0 place-items-center rounded-full border',
                          style.ring
                        )}
                      >
                        <Icon className="size-3.5" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[12px] font-medium">{check.label}</span>
                          <Badge variant={style.badge} className="px-2 py-0 text-[9px]">
                            {check.version ?? style.label}
                          </Badge>
                        </div>
                        {check.detail && (
                          <p className="mt-1 break-words font-mono text-[10px] leading-relaxed text-muted-foreground">
                            {check.detail}
                          </p>
                        )}
                      </div>
                    </div>
                    {check.fixCommand && (
                      <div className="mt-2.5 flex items-center gap-2 pl-10">
                        <code className="flex-1 overflow-x-auto whitespace-nowrap rounded-lg border border-border/60 bg-background/60 px-2.5 py-1.5 font-mono text-[10.5px] text-foreground/85">
                          {check.fixCommand}
                        </code>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          aria-label="Copy fix command"
                          onClick={() => void copyFix(check.fixCommand as string)}
                          className="text-muted-foreground hover:text-foreground"
                        >
                          <Copy className="size-3.5" />
                        </Button>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </ScrollArea>
        ) : (
          <div className="rounded-xl border border-border/60 bg-background/20 p-6 text-center text-xs text-muted-foreground">
            Doctor has not run yet.
          </div>
        )}

        {import.meta.env.DEV && (
          <div className="rounded-xl border border-dashed border-primary/30 bg-[var(--accent-softer)] p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 text-[11px] font-semibold">
                  <TerminalSquare className="size-3.5 text-accent" />
                  Job system test
                  <span className="rounded-full border border-primary/30 bg-primary/10 px-1.5 py-0.5 text-[8px] font-bold tracking-widest text-accent">
                    DEV
                  </span>
                </div>
                <p className="mt-1 text-[10.5px] leading-relaxed text-muted-foreground">
                  Runs a cancellable 10-second job, logs every 500 ms and opens the logs drawer.
                </p>
              </div>
              {running && job?.type === 'demo.sleep' ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void cancelJob()}
                  className="h-8 gap-1.5 text-[10.5px] text-[var(--danger)]"
                >
                  <Square className="size-2.5 fill-current" />
                  Cancel job
                </Button>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => void startDemo()}
                  className="h-8 gap-1.5 text-[10.5px]"
                >
                  <Play className="size-3" />
                  Run 10s demo
                </Button>
              )}
            </div>
            {running && job?.type === 'demo.sleep' && (
              <div className="mt-3">
                <div className="mb-1.5 flex justify-between font-mono text-[9.5px] text-muted-foreground">
                  <span>{job.status}</span>
                  <span>{Math.round(job.progress * 100)}%</span>
                </div>
                <Progress value={job.progress * 100} className="h-1" />
              </div>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/50 pt-3 text-[9.5px] text-muted-foreground">
          <span>
            {report ? `Checked ${formatDateTime(report.checkedAt)}` : 'Not checked'}
            {appInfo
              ? ` · Electron ${appInfo.electronVersion} · Node ${appInfo.nodeVersion} · ${appInfo.arch}`
              : ''}
          </span>
          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() =>
                void call(window.api.app.openLogs()).catch(() => toast.error('Could not open logs'))
              }
              className="h-7 gap-1.5 text-[10px]"
            >
              <FolderOpen className="size-3" /> Logs
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={loading}
              onClick={() => void runDoctor()}
              className="h-7 gap-1.5 text-[10px]"
            >
              <RefreshCw className={cn('size-3', loading && 'animate-spin')} />
              Run again
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
