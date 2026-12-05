import {
  ArrowUpRight,
  Clapperboard,
  FolderOpen,
  HardDrive,
  Laptop,
  Plus,
  ShieldCheck
} from 'lucide-react'
import { STEP_LABELS, type StepId } from '@shared/project-steps'
import { formatRelative } from '@renderer/lib/format'
import { useAppStore } from '@renderer/stores/app-store'
import logo from '@renderer/assets/logo.png'
import { Badge } from '@renderer/components/ui/badge'
import { Button } from '@renderer/components/ui/button'

interface EmptyStateProps {
  onNewProject: () => void
}

export function EmptyState({ onNewProject }: EmptyStateProps) {
  const projects = useAppStore((state) => state.projects)
  const openProject = useAppStore((state) => state.openProject)

  return (
    <div className="flex min-h-full items-center justify-center px-6 py-10">
      <div className="fade-up w-full max-w-[760px] text-center">
        <div className="relative mx-auto mb-7 grid size-[76px] place-items-center">
          <div className="absolute inset-0 rotate-6 rounded-[24px] border border-primary/20" />
          <div className="absolute -inset-2.5 rounded-[30px] border border-border/30" />
          <div className="absolute inset-0 rounded-[24px] bg-primary/10 blur-2xl" />
          <div className="relative size-[60px] overflow-hidden rounded-[20px] bg-white shadow-[0_18px_40px_-16px_rgba(124,127,242,0.95)]">
            <img src={logo} alt="ClipForge logo" className="size-full object-cover" />
          </div>
        </div>

        <Badge
          variant="outline"
          className="mx-auto mb-4 border-primary/25 bg-[var(--accent-softer)] text-accent"
        >
          Phase 0 · Foundations
        </Badge>
        <h1 className="text-[34px] font-semibold leading-[1.08] tracking-[-0.035em] sm:text-[42px]">
          Your first clip starts here.
        </h1>
        <p className="mx-auto mt-3 max-w-[470px] text-[13.5px] leading-relaxed text-muted-foreground">
          ClipForge turns long podcasts into short, captioned clips without sending your media to a
          cloud. Create a project and it will be waiting for you after a restart.
        </p>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
          <Button size="lg" className="gap-2" onClick={onNewProject}>
            <Plus className="size-4" />
            New project
          </Button>
          <Button
            size="lg"
            variant="outline"
            className="gap-2"
            onClick={() => useAppStore.getState().setLogsOpen(true)}
          >
            <FolderOpen className="size-4" />
            Open logs
          </Button>
        </div>

        <div className="mt-7 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-[10.5px] text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <Laptop className="size-3.5 text-accent/80" />
            macOS · Apple Silicon
          </span>
          <span className="flex items-center gap-1.5">
            <ShieldCheck className="size-3.5 text-accent/80" />
            Local-first, private by default
          </span>
          <span className="flex items-center gap-1.5">
            <HardDrive className="size-3.5 text-accent/80" />
            Projects in ~/ClipForge
          </span>
        </div>

        {projects.length > 0 && (
          <div className="mx-auto mt-9 max-w-[560px] text-left">
            <div className="mb-2.5 px-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
              Recent projects
            </div>
            <div className="grid gap-2">
              {projects.slice(0, 3).map((project) => {
                const done = Object.values(project.steps).filter(
                  (status) => status === 'done'
                ).length
                const furthest = (Object.entries(project.steps).find(
                  ([, status]) => status !== 'locked' && status !== 'done'
                )?.[0] ?? 'source') as StepId
                return (
                  <button
                    key={project.id}
                    type="button"
                    onClick={() => void openProject(project.id)}
                    className="group flex items-center gap-3 rounded-xl border border-border/60 bg-card/50 px-3.5 py-3 text-left transition hover:border-primary/30 hover:bg-card"
                  >
                    <span className="grid size-9 shrink-0 place-items-center rounded-xl border border-border/60 bg-muted/40">
                      <Clapperboard className="size-4 text-muted-foreground" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[12.5px] font-medium">
                        {project.name}
                      </span>
                      <span className="block text-[10.5px] text-muted-foreground">
                        {formatRelative(project.updatedAt)} · next: {STEP_LABELS[furthest]} · {done}
                        /5 done
                      </span>
                    </span>
                    <ArrowUpRight className="size-4 text-muted-foreground transition group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-accent" />
                  </button>
                )
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
