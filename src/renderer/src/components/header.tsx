import type { ReactNode } from 'react'
import {
  Check,
  ChevronDown,
  Folder,
  FolderKanban,
  Pencil,
  Plus,
  Settings,
  Stethoscope,
  TerminalSquare,
  Trash2
} from 'lucide-react'
import logo from '@renderer/assets/logo.png'
import { cn } from '@renderer/lib/utils'
import { formatRelative } from '@renderer/lib/format'
import { useAppStore } from '@renderer/stores/app-store'
import { Button } from '@renderer/components/ui/button'
import { Progress } from '@renderer/components/ui/progress'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@renderer/components/ui/dropdown-menu'
import { Tooltip, TooltipContent, TooltipTrigger } from '@renderer/components/ui/tooltip'

interface HeaderProps {
  onOpenSettings: () => void
  onOpenDoctor: () => void
  onNewProject: () => void
  onRenameProject: () => void
  onDeleteProject: () => void
}

function HeaderAction({
  label,
  onClick,
  children,
  showDot = false
}: {
  label: string
  onClick: () => void
  children: ReactNode
  showDot?: boolean
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={label}
          onClick={onClick}
          className="no-drag relative size-9 rounded-full border border-transparent text-muted-foreground hover:border-border/70 hover:bg-card/60 hover:text-foreground"
        >
          {children}
          {showDot && (
            <span className="absolute right-1.5 top-1.5 size-1.5 rounded-full bg-primary shadow-[0_0_0_3px_rgba(124,127,242,0.15)]" />
          )}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}

export function Header({
  onOpenSettings,
  onOpenDoctor,
  onNewProject,
  onRenameProject,
  onDeleteProject
}: HeaderProps) {
  const appInfo = useAppStore((state) => state.appInfo)
  const projects = useAppStore((state) => state.projects)
  const project = useAppStore((state) => state.project)
  const openProject = useAppStore((state) => state.openProject)
  const jobRunning = useAppStore(
    (state) => state.currentJob?.status === 'running' || state.currentJob?.status === 'queued'
  )
  const exportJob = useAppStore((state) =>
    state.currentJob?.type === 'studio.export' &&
    (state.currentJob.status === 'running' || state.currentJob.status === 'queued')
      ? state.currentJob
      : null
  )

  const doneSteps = project ? Object.values(project.steps).filter((s) => s === 'done').length : 0

  return (
    <header className="app-drag relative z-30 flex h-[60px] shrink-0 items-center gap-4 border-b border-border/40 bg-[var(--header)] pl-[92px] pr-4 backdrop-blur-xl">
      <div className="flex shrink-0 items-center gap-2.5">
        <div className="grid size-8 place-items-center overflow-hidden rounded-[11px] bg-white shadow-[0_10px_24px_-10px_rgba(124,127,242,0.9)]">
          <img src={logo} alt="ClipForge logo" className="size-full object-cover" />
        </div>
        <div className="flex items-baseline gap-1.5">
          <span className="text-base font-semibold tracking-tight">ClipForge</span>
          <span className="rounded-full border border-border/80 px-1.5 py-0.5 text-2xs font-semibold tracking-[0.08em] text-muted-foreground">
            V4
          </span>
        </div>
      </div>

      <div className="h-5 w-px bg-border/60" />

      <div className="no-drag flex min-w-0 items-center">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className={cn(
                'group flex h-10 min-w-0 items-center gap-2.5 rounded-full border border-border/60 bg-card/45 px-3.5 text-left transition',
                'hover:border-border hover:bg-card/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40'
              )}
            >
              <FolderKanban className="size-4 shrink-0 text-accent" />
              <span className="flex min-w-0 flex-col justify-center leading-none">
                <span className="mb-1 text-2xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                  Project
                </span>
                <span className="max-w-[230px] truncate text-xs font-medium">
                  {project?.name ?? 'No project open'}
                </span>
              </span>
              <ChevronDown className="size-3.5 shrink-0 text-muted-foreground transition group-data-[state=open]:rotate-180" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-[320px]">
            <DropdownMenuLabel>Recent projects</DropdownMenuLabel>
            {projects.length === 0 && (
              <div className="px-2.5 pb-2 pt-1 text-xs text-muted-foreground">
                No projects yet — create your first one below.
              </div>
            )}
            {projects.slice(0, 8).map((candidate) => {
              const completed = Object.values(candidate.steps).filter((s) => s === 'done').length
              return (
                <DropdownMenuItem
                  key={candidate.id}
                  className="gap-2.5 py-2.5"
                  onSelect={() => {
                    void openProject(candidate.id)
                  }}
                >
                  <span className="grid size-7 shrink-0 place-items-center rounded-lg border border-border/60 bg-muted/50">
                    <Folder className="size-3.5 text-muted-foreground" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-medium">{candidate.name}</span>
                    <span className="block text-2xs text-muted-foreground">
                      {formatRelative(candidate.updatedAt)} · {completed}/5 steps
                    </span>
                  </span>
                  {candidate.id === project?.id && <Check className="size-4 text-accent" />}
                </DropdownMenuItem>
              )
            })}
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={onNewProject}>
              <Plus />
              New project…
              <span className="ml-auto rounded border border-border/60 px-1.5 py-0.5 text-2xs text-muted-foreground">
                ⌘N
              </span>
            </DropdownMenuItem>
            <DropdownMenuItem disabled={!project} onSelect={onRenameProject}>
              <Pencil />
              Rename
            </DropdownMenuItem>
            <DropdownMenuItem
              disabled={!project}
              onSelect={onDeleteProject}
              className="text-[var(--danger)] focus:text-[var(--danger)] [&_svg]:text-[var(--danger)]"
            >
              <Trash2 />
              Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <div className="ml-auto flex items-center gap-1.5">
        {exportJob && (
          <div className="mr-1 hidden items-center gap-2 rounded-full border border-primary/30 bg-[var(--accent-soft)] px-2.5 py-1 text-2xs text-accent sm:flex">
            <Progress value={exportJob.progress * 100} className="h-1 w-16" />
            <span className="font-mono">{Math.round(exportJob.progress * 100)}%</span>
          </div>
        )}
        {appInfo && (
          <div className="mr-1 hidden items-center gap-1.5 rounded-full border border-border/60 bg-card/30 px-2.5 py-1 text-2xs text-muted-foreground xl:flex">
            <span className="size-1.5 rounded-full bg-[var(--success)]" />
            {appInfo.arch === 'arm64' ? 'Apple Silicon' : appInfo.arch} · local-first
          </div>
        )}
        <HeaderAction label="Settings" onClick={onOpenSettings}>
          <Settings className="size-[17px]" />
        </HeaderAction>
        <HeaderAction label="Doctor" onClick={onOpenDoctor}>
          <Stethoscope className="size-[17px]" />
        </HeaderAction>
        <HeaderAction
          label="Job logs"
          onClick={() => {
            const state = useAppStore.getState()
            state.setLogsOpen(!state.logsOpen)
          }}
          showDot={jobRunning}
        >
          <TerminalSquare className="size-[17px]" />
        </HeaderAction>
      </div>

      {project && (
        <span className="sr-only" aria-live="polite">
          {doneSteps} of 5 steps complete
        </span>
      )}
    </header>
  )
}
