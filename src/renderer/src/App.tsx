import { useEffect, useState } from 'react'
import { AlertTriangle, Clapperboard, Loader2 } from 'lucide-react'
import { applyTheme } from '@renderer/lib/theme'
import { useAppStore } from '@renderer/stores/app-store'
import { DoctorDialog } from '@renderer/components/doctor-dialog'
import { EmptyState } from '@renderer/components/empty-state'
import { FloatingActions } from '@renderer/components/floating-actions'
import { Header } from '@renderer/components/header'
import { LogsDrawer } from '@renderer/components/logs-drawer'
import {
  DeleteProjectDialog,
  NewProjectDialog,
  RenameProjectDialog
} from '@renderer/components/project-dialogs'
import { SettingsDialog } from '@renderer/components/settings-dialog'
import { StepPanel } from '@renderer/components/step-panel'
import { StepTabs } from '@renderer/components/step-tabs'
import { SourceStep } from '@renderer/steps/source/SourceStep'
import { TranscriptionStep } from '@renderer/steps/transcription/TranscriptionStep'
import { ClipsStep } from '@renderer/steps/clips/ClipsStep'
import { StudioStep } from '@renderer/steps/studio/StudioStep'
import { CaptionsStep } from '@renderer/steps/captions/CaptionsStep'
import { ExportStep } from '@renderer/steps/export/ExportStep'
import { Button } from '@renderer/components/ui/button'
import { Toaster } from '@renderer/components/ui/sonner'
import { StepErrorBoundary } from '@renderer/components/step-error-boundary'
import { cn } from '@renderer/lib/utils'
import { TooltipProvider } from '@renderer/components/ui/tooltip'

function BootScreen({ booting, error }: { booting: boolean; error: string | null }) {
  return (
    <div className="flex h-full items-center justify-center px-8">
      <div className="fade-up flex w-full max-w-[420px] flex-col items-center text-center">
        <div className="relative mb-6 grid size-[72px] place-items-center">
          <div className="absolute inset-0 rounded-[24px] border border-border/40" />
          <div className="absolute inset-0 rounded-[24px] bg-primary/10 blur-2xl" />
          <div className="relative grid size-[58px] place-items-center rounded-[19px] bg-gradient-to-br from-[#9093f8] to-[#5d60d8] shadow-[0_18px_40px_-16px_rgba(124,127,242,0.95)]">
            <Clapperboard className="size-7 text-white" strokeWidth={1.9} />
          </div>
        </div>
        <h1 className="text-2xl font-semibold tracking-tight">ClipForge</h1>
        {error ? (
          <>
            <div className="mt-4 flex items-center gap-2 rounded-xl border border-[rgba(239,107,107,0.25)] bg-[rgba(239,107,107,0.07)] px-3.5 py-2.5 text-left text-2xs text-[var(--danger)]">
              <AlertTriangle className="size-4 shrink-0" />
              <span>{error}</span>
            </div>
            <Button
              className="mt-5"
              onClick={() => {
                useAppStore.setState({ booted: false, booting: false, bootError: null })
                void useAppStore.getState().boot()
              }}
            >
              Try again
            </Button>
          </>
        ) : (
          <div className="mt-3 flex items-center gap-2 text-2xs text-muted-foreground">
            <Loader2 className="size-3.5 animate-spin text-accent" />
            {booting ? 'Warming up the forge…' : 'Starting…'}
          </div>
        )}
      </div>
    </div>
  )
}

export default function App() {
  const boot = useAppStore((state) => state.boot)
  const booting = useAppStore((state) => state.booting)
  const booted = useAppStore((state) => state.booted)
  const bootError = useAppStore((state) => state.bootError)
  const project = useAppStore((state) => state.project)
  const activeStep = useAppStore((state) => state.activeStep)
  const theme = useAppStore((state) => state.settings?.theme ?? 'dark')
  const logsOpen = useAppStore((state) => state.logsOpen)
  const studioFullHeight = activeStep === 'studio'

  const [settingsOpen, setSettingsOpen] = useState(false)
  const [doctorOpen, setDoctorOpen] = useState(false)
  const [newProjectOpen, setNewProjectOpen] = useState(false)
  const [renameProjectOpen, setRenameProjectOpen] = useState(false)
  const [deleteProjectOpen, setDeleteProjectOpen] = useState(false)

  useEffect(() => {
    void boot()
  }, [boot])

  useEffect(() => {
    const unsubscribe = window.api.jobs.onEvent((event) => {
      useAppStore.getState().handleJobEvent(event)
    })
    return unsubscribe
  }, [])

  useEffect(() => {
    const unsubscribe = window.api.clips.onEvent((event) => {
      useAppStore.getState().handleClipsEvent(event)
    })
    return unsubscribe
  }, [])

  useEffect(() => {
    applyTheme(theme)
  }, [theme])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.metaKey && event.key.toLowerCase() === 'n') {
        event.preventDefault()
        setNewProjectOpen(true)
      }
      if (event.metaKey && event.key === ',') {
        event.preventDefault()
        setSettingsOpen(true)
      }
      if (event.key === 'Escape' && logsOpen) {
        useAppStore.getState().setLogsOpen(false)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [logsOpen])

  if (!booted) {
    return (
      <TooltipProvider>
        <div className="relative flex h-full flex-col">
          <div className="app-drag h-[38px] shrink-0" />
          <BootScreen booting={booting} error={bootError} />
        </div>
      </TooltipProvider>
    )
  }

  return (
    <TooltipProvider delayDuration={250}>
      <div className="relative flex h-full flex-col overflow-hidden">
        <Header
          onOpenSettings={() => setSettingsOpen(true)}
          onOpenDoctor={() => setDoctorOpen(true)}
          onNewProject={() => setNewProjectOpen(true)}
          onRenameProject={() => setRenameProjectOpen(true)}
          onDeleteProject={() => setDeleteProjectOpen(true)}
        />

        <main className="relative min-h-0 flex-1">
          {project ? (
            <div className="flex h-full flex-col">
              <div className="mx-auto w-full max-w-[1200px] shrink-0 px-5 pt-5">
                <StepTabs
                  project={project}
                  activeStep={activeStep}
                  onSelect={(step) => useAppStore.getState().setActiveStep(step)}
                />
              </div>
              <div
                className={cn(
                  'min-h-0 flex-1',
                  studioFullHeight ? 'overflow-hidden' : 'overflow-y-auto'
                )}
              >
                <div
                  className={cn(
                    'mx-auto w-full max-w-[1200px]',
                    studioFullHeight ? 'h-full px-5 pb-4 pt-3' : 'px-5 pb-28 pt-5'
                  )}
                >
                  {activeStep === 'source' ? (
                    <StepErrorBoundary step="source">
                      <SourceStep project={project} />
                    </StepErrorBoundary>
                  ) : activeStep === 'transcription' ? (
                    <StepErrorBoundary step="transcription">
                      <TranscriptionStep project={project} />
                    </StepErrorBoundary>
                  ) : activeStep === 'clips' ? (
                    <StepErrorBoundary step="clips">
                      <ClipsStep project={project} />
                    </StepErrorBoundary>
                  ) : activeStep === 'studio' ? (
                    <StepErrorBoundary step="studio">
                      <StudioStep project={project} />
                    </StepErrorBoundary>
                  ) : activeStep === 'captions' ? (
                    <StepErrorBoundary step="captions">
                      <CaptionsStep project={project} />
                    </StepErrorBoundary>
                  ) : activeStep === 'export' ? (
                    <StepErrorBoundary step="export">
                      <ExportStep projectId={project.id} />
                    </StepErrorBoundary>
                  ) : (
                    <StepErrorBoundary step={activeStep}>
                      <StepPanel project={project} step={activeStep} />
                    </StepErrorBoundary>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="h-full overflow-y-auto">
              <EmptyState onNewProject={() => setNewProjectOpen(true)} />
            </div>
          )}
        </main>

        <FloatingActions />
        <LogsDrawer />

        <SettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} />
        <DoctorDialog open={doctorOpen} onOpenChange={setDoctorOpen} />
        <NewProjectDialog open={newProjectOpen} onOpenChange={setNewProjectOpen} />
        <RenameProjectDialog open={renameProjectOpen} onOpenChange={setRenameProjectOpen} />
        <DeleteProjectDialog open={deleteProjectOpen} onOpenChange={setDeleteProjectOpen} />

        <Toaster theme={theme} />
      </div>
    </TooltipProvider>
  )
}
