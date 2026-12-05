import { useEffect, useState, type ReactNode } from 'react'
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock3,
  FolderOpen,
  Loader2,
  Download,
  Play,
  RotateCcw,
  Sparkles,
  Wrench
} from 'lucide-react'
import {
  STEP_DESCRIPTIONS,
  STEP_LABELS,
  STEP_NUMBERS,
  STEP_PHASES,
  type StepId,
  type StepStatus
} from '@shared/project-steps'
import type { Project } from '@shared/ipc-contract'
import { STEP_HEADLINES, STEP_ICONS, STEP_PLANS } from '@renderer/lib/step-content'
import { formatDateTime, formatRelative } from '@renderer/lib/format'
import { cn } from '@renderer/lib/utils'
import { useAppStore } from '@renderer/stores/app-store'
import { Badge } from '@renderer/components/ui/badge'
import { Button } from '@renderer/components/ui/button'
import { Card } from '@renderer/components/ui/card'

interface StepPanelProps {
  project: Project
  step: StepId
}

const STATUS_TEXT: Record<StepStatus, string> = {
  locked: 'Locked',
  ready: 'Ready',
  running: 'Running',
  done: 'Done',
  error: 'Error'
}

const STATUS_CLASS: Record<StepStatus, string> = {
  locked: 'border-border text-muted-foreground',
  ready: 'border-border text-muted-foreground',
  running: 'border-primary/30 bg-[var(--accent-soft)] text-accent',
  done: 'border-[rgba(117,199,154,0.25)] bg-[rgba(117,199,154,0.12)] text-[var(--success)]',
  error: 'border-[rgba(239,107,107,0.25)] bg-[rgba(239,107,107,0.1)] text-[var(--danger)]'
}

const SEGMENT_COLOR: Record<StepStatus, string> = {
  locked: 'bg-muted/60',
  ready: 'bg-muted-foreground/35',
  running: 'bg-primary/60',
  done: 'bg-[var(--success)]/80',
  error: 'bg-[var(--danger)]/80'
}

function MetaRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <dt className="shrink-0 text-muted-foreground">{label}</dt>
      <dd className="min-w-0 truncate text-right text-foreground/90">{children}</dd>
    </div>
  )
}

export function StepPanel({ project, step }: StepPanelProps) {
  const appInfo = useAppStore((state) => state.appInfo)
  const setStepStatus = useAppStore((state) => state.setStepStatus)
  const studioState = useAppStore((state) => state.studioState)
  const refreshStudioState = useAppStore((state) => state.refreshStudioState)
  const openProjectFolder = useAppStore((state) => state.openProjectFolder)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (step === 'captions' && !studioState) {
      void refreshStudioState(project.id)
    }
  }, [step, project.id, studioState, refreshStudioState])

  const Icon = STEP_ICONS[step]
  const status = project.steps[step]
  const phase = STEP_PHASES[step]
  const doneSteps = Object.values(project.steps).filter((value) => value === 'done').length
  const projectDirectory = appInfo ? `${appInfo.workspaceDir}/${project.id}` : project.id

  const changeStatus = async (next: StepStatus): Promise<void> => {
    if (busy) return
    setBusy(true)
    try {
      await setStepStatus(step, next)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="fade-up grid gap-5 lg:grid-cols-[minmax(0,1fr)_286px]">
      <Card className="noise relative overflow-hidden border-border/70">
        <div className="pointer-events-none absolute -right-24 -top-28 size-72 rounded-full bg-primary/10 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-32 -left-24 size-64 rounded-full bg-[rgba(224,156,102,0.05)] blur-3xl" />

        <div className="relative p-6 sm:p-7">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="rounded-full border border-border/70 bg-background/30 px-2.5 py-1 text-[9.5px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
              Step 0{STEP_NUMBERS[step]} of 05
            </span>
            <span
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10.5px] font-medium',
                STATUS_CLASS[status]
              )}
            >
              {status === 'running' && <Loader2 className="size-3 animate-spin" />}
              {status === 'done' && <Check className="size-3" />}
              {status === 'error' && <span className="size-1.5 rounded-full bg-current" />}
              {STATUS_TEXT[status]}
            </span>
            <span className="ml-auto rounded-full border border-border/60 px-2.5 py-1 text-[10px] text-muted-foreground">
              Phase {phase}
            </span>
          </div>

          <div className="mt-6 flex items-start gap-4 sm:gap-5">
            <div className="relative grid size-[58px] shrink-0 place-items-center rounded-2xl border border-primary/20 bg-gradient-to-br from-[rgba(124,127,242,0.22)] to-[rgba(124,127,242,0.06)] text-accent shadow-[0_14px_34px_-18px_rgba(124,127,242,0.8)]">
              <Icon className="size-6" strokeWidth={1.8} />
              <span className="absolute -right-1 -top-1 size-2.5 rounded-full border-2 border-card bg-primary" />
            </div>
            <div className="min-w-0">
              <h1 className="text-[26px] font-semibold leading-tight tracking-[-0.02em] sm:text-[30px]">
                {STEP_HEADLINES[step]}
              </h1>
              <p className="mt-2 max-w-[560px] text-[13px] leading-relaxed text-muted-foreground">
                {STEP_DESCRIPTIONS[step]}
              </p>
            </div>
          </div>

          <div className="mt-7">
            <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
              <Sparkles className="size-3.5 text-accent" />
              What this step will do
            </div>
            <div className="mt-3 grid gap-2 sm:grid-cols-3">
              {STEP_PLANS[step].map((item, index) => (
                <div
                  key={item}
                  className="group rounded-xl border border-border/55 bg-background/25 p-3 transition hover:border-border hover:bg-background/40"
                >
                  <span className="text-[10px] font-semibold text-accent/80">0{index + 1}</span>
                  <p className="mt-1.5 text-[11.5px] leading-relaxed text-muted-foreground">
                    {item}
                  </p>
                </div>
              ))}
            </div>
          </div>

          {step === 'captions' && studioState && studioState.exports.length === 0 && (
            <div className="mt-5 flex items-start gap-2 rounded-xl border border-[rgba(255,196,0,0.25)] bg-[rgba(255,196,0,0.06)] px-3 py-2.5 text-[10px] leading-relaxed text-[var(--warning)]">
              <Download className="mt-0.5 size-3.5 shrink-0" />
              <div>
                <div className="font-medium">Export at least one clip first</div>
                <div className="mt-0.5">
                  The Captions step writes copy for finished clips. Open Clip Studio, export a clip,
                  then come back.
                </div>
              </div>
            </div>
          )}

          <div className="mt-5 flex items-center gap-3 rounded-xl border border-border/55 bg-background/20 px-4 py-3">
            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-muted/60">
              <Clock3 className="size-4 text-muted-foreground" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-medium">Coming in Phase {phase}</div>
              <div className="mt-0.5 text-[11px] text-muted-foreground">
                This placeholder becomes the real {STEP_LABELS[step]} workspace in Phase {phase}.
              </div>
            </div>
            <Badge variant="outline" className="hidden sm:inline-flex">
              Planned
            </Badge>
          </div>

          {status === 'running' && (
            <div className="mt-4 flex items-center gap-2.5 rounded-xl border border-primary/25 bg-[var(--accent-softer)] px-4 py-2.5 text-xs text-accent">
              <Loader2 className="size-3.5 animate-spin" />A job is running for this step. Live
              output is in the logs drawer.
            </div>
          )}
          {status === 'error' && (
            <div className="mt-4 flex items-center gap-2.5 rounded-xl border border-[rgba(239,107,107,0.25)] bg-[rgba(239,107,107,0.07)] px-4 py-2.5 text-xs text-[var(--danger)]">
              <AlertTriangle className="size-3.5" />
              This step is marked as failed. Reset it or run it again.
            </div>
          )}

          {import.meta.env.DEV && (
            <div className="mt-5 rounded-2xl border border-dashed border-primary/25 bg-[var(--accent-softer)] p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-foreground/90">
                    <Wrench className="size-3.5 text-accent" />
                    Developer tools
                    <span className="rounded-full border border-primary/30 bg-primary/10 px-1.5 py-0.5 text-[8px] font-bold tracking-widest text-accent">
                      DEV
                    </span>
                  </div>
                  <p className="mt-1.5 max-w-[430px] text-[11px] leading-relaxed text-muted-foreground">
                    Phase 0 only. Step statuses are written to project.json, so locking survives a
                    relaunch. Completing a step unlocks the next one.
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={busy}
                    onClick={() => void changeStatus('running')}
                    className="h-7 gap-1.5 px-2.5 text-[10.5px]"
                  >
                    <Play className="size-3" />
                    Running
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={busy}
                    onClick={() => void changeStatus('error')}
                    className="h-7 gap-1.5 px-2.5 text-[10.5px] text-[var(--danger)] hover:text-[var(--danger)]"
                  >
                    <AlertTriangle className="size-3" />
                    Error
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={busy || status === 'ready'}
                    onClick={() => void changeStatus('ready')}
                    className="h-7 gap-1.5 px-2.5 text-[10.5px]"
                  >
                    <RotateCcw className="size-3" />
                    Reset
                  </Button>
                </div>
              </div>
              <div className="mt-3 flex items-center justify-between gap-3 border-t border-primary/10 pt-3">
                <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
                  <span className="size-1.5 rounded-full bg-[var(--success)]" />
                  This build has no real Source work yet — use this button to test locking.
                </div>
                <Button
                  size="sm"
                  variant={status === 'done' ? 'outline' : 'default'}
                  disabled={busy}
                  onClick={() => void changeStatus(status === 'done' ? 'ready' : 'done')}
                  className="h-8 gap-1.5 px-3 text-[11px]"
                >
                  {status === 'done' ? (
                    <>
                      <RotateCcw className="size-3.5" />
                      Mark not done
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="size-3.5" />
                      Mark step done
                    </>
                  )}
                </Button>
              </div>
            </div>
          )}
        </div>
      </Card>

      <div className="flex flex-col gap-4">
        <Card className="p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-[13px] font-semibold tracking-tight">Project</h2>
            <Badge variant="secondary">{doneSteps}/5 done</Badge>
          </div>
          <div className="mt-3 flex gap-1">
            {Object.entries(project.steps).map(([stepId, stepStatus]) => (
              <span
                key={stepId}
                title={`${STEP_LABELS[stepId as StepId]}: ${stepStatus}`}
                className={cn('h-1.5 flex-1 rounded-full', SEGMENT_COLOR[stepStatus])}
              />
            ))}
          </div>
          <dl className="mt-4 space-y-2.5 text-[11px]">
            <MetaRow label="Created">{formatDateTime(project.createdAt)}</MetaRow>
            <MetaRow label="Updated">{formatRelative(project.updatedAt)}</MetaRow>
            <MetaRow label="Folder">
              <span className="font-mono text-[10px]" title={projectDirectory}>
                …/{project.id}
              </span>
            </MetaRow>
          </dl>
          <Button
            variant="outline"
            size="sm"
            className="mt-4 w-full justify-between"
            onClick={() => void openProjectFolder()}
          >
            <span className="flex items-center gap-2">
              <FolderOpen className="size-3.5" />
              Open project folder
            </span>
            <ArrowRight className="size-3.5 text-muted-foreground" />
          </Button>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-[13px] font-semibold tracking-tight">Foundation online</h2>
            <Badge variant="default">P0</Badge>
          </div>
          <p className="mt-1.5 text-[11px] leading-relaxed text-muted-foreground">
            The shell, storage and services this stepper runs on.
          </p>
          <ul className="mt-3.5 space-y-2">
            {[
              'Typed IPC with zod',
              'Projects saved on disk',
              'Settings + keychain secrets',
              'Cancellable jobs with live logs',
              'Range-capable local media server',
              'Real Doctor checks'
            ].map((item) => (
              <li key={item} className="flex items-center gap-2 text-[11px] text-foreground/85">
                <CheckCircle2 className="size-3.5 shrink-0 text-[var(--success)]" />
                {item}
              </li>
            ))}
          </ul>
          <div className="mt-4 flex items-center gap-2 rounded-lg border border-border/50 bg-background/25 px-2.5 py-2 text-[10px] text-muted-foreground">
            <CalendarClock className="size-3.5" />
            Next up: Source upload in Phase 1
          </div>
        </Card>
      </div>
    </div>
  )
}
