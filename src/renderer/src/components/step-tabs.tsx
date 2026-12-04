import { Check, Loader2, Lock } from 'lucide-react'
import {
  STEP_IDS,
  STEP_LABELS,
  STEP_NUMBERS,
  type StepId,
  type StepStatus
} from '@shared/project-steps'
import type { Project } from '@shared/ipc-contract'
import { STEP_ICONS } from '@renderer/lib/step-content'
import { cn } from '@renderer/lib/utils'
import { Tabs, TabsList, TabsTrigger } from '@renderer/components/ui/tabs'

interface StepTabsProps {
  project: Project
  activeStep: StepId
  onSelect: (step: StepId) => void
}

const ICON_STATUS_STYLES: Record<StepStatus, string> = {
  locked: 'border-border/50 bg-transparent text-muted-foreground/50',
  ready: 'border-border/80 bg-card/50 text-muted-foreground',
  running: 'border-primary/30 bg-[var(--accent-soft)] text-accent',
  done: 'border-[rgba(117,199,154,0.25)] bg-[rgba(117,199,154,0.12)] text-[var(--success)]',
  error: 'border-[rgba(239,107,107,0.25)] bg-[rgba(239,107,107,0.1)] text-[var(--danger)]'
}

function StatusGlyph({ status }: { status: StepStatus }) {
  if (status === 'locked') {
    return <Lock className="size-3 text-muted-foreground/60" aria-label="Locked" />
  }
  if (status === 'running') {
    return <Loader2 className="size-3.5 animate-spin text-accent" aria-label="Running" />
  }
  if (status === 'done') {
    return <Check className="size-3.5 text-[var(--success)]" aria-label="Done" />
  }
  if (status === 'error') {
    return (
      <span
        className="size-2 rounded-full bg-[var(--danger)] shadow-[0_0_0_3px_rgba(239,107,107,0.12)]"
        aria-label="Error"
      />
    )
  }
  return (
    <span className="size-1.5 rounded-full border border-muted-foreground/60" aria-label="Ready" />
  )
}

export function StepTabs({ project, activeStep, onSelect }: StepTabsProps) {
  return (
    <Tabs value={activeStep} onValueChange={(value) => onSelect(value as StepId)}>
      <TabsList className="grid h-[62px] w-full grid-cols-5 gap-1 rounded-[21px] border-border/50 bg-card/25 p-1.5 shadow-inner">
        {STEP_IDS.map((step) => {
          const status = project.steps[step]
          const Icon = STEP_ICONS[step]
          const locked = status === 'locked'
          const active = step === activeStep
          return (
            <TabsTrigger
              key={step}
              value={step}
              disabled={locked}
              aria-label={`${STEP_LABELS[step]} — ${status}`}
              className={cn(
                'group relative flex h-full min-w-0 items-center gap-2.5 rounded-2xl px-2.5 text-left transition-all data-[state=active]:bg-card/90 data-[state=active]:shadow-[0_8px_26px_-14px_var(--shadow-color)] data-[state=active]:ring-1 data-[state=active]:ring-primary/70',
                locked && 'cursor-not-allowed opacity-45',
                active && 'text-foreground'
              )}
            >
              <span
                className={cn(
                  'grid size-8 shrink-0 place-items-center rounded-xl border transition-colors',
                  ICON_STATUS_STYLES[status]
                )}
              >
                <Icon className="size-4" strokeWidth={1.9} />
              </span>
              <span className="flex min-w-0 flex-1 flex-col items-start leading-none">
                <span className="mb-1 hidden text-[9px] font-semibold uppercase tracking-[0.16em] text-muted-foreground/80 2xl:block">
                  Step 0{STEP_NUMBERS[step]}
                </span>
                <span className="truncate text-[12.5px] font-medium">{STEP_LABELS[step]}</span>
              </span>
              <span className="flex size-4 shrink-0 items-center justify-center">
                <StatusGlyph status={status} />
              </span>
              {active && (
                <span className="absolute inset-x-6 -bottom-[7px] h-[2px] rounded-full bg-primary/70" />
              )}
            </TabsTrigger>
          )
        })}
      </TabsList>
    </Tabs>
  )
}
