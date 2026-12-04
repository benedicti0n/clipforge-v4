import type { ReactNode } from 'react'
import { FolderOpen, Moon, Sun } from 'lucide-react'
import { useAppStore } from '@renderer/stores/app-store'
import { Button } from '@renderer/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@renderer/components/ui/tooltip'

function FloatingAction({
  label,
  onClick,
  disabled,
  children
}: {
  label: string
  onClick: () => void
  disabled?: boolean
  children: ReactNode
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span>
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label={label}
            disabled={disabled}
            onClick={onClick}
            className="size-11 rounded-full border-border/70 bg-[var(--glass)] text-muted-foreground shadow-[0_14px_36px_-16px_var(--shadow-color)] backdrop-blur-xl transition hover:border-primary/40 hover:bg-card hover:text-foreground disabled:opacity-40"
          >
            {children}
          </Button>
        </span>
      </TooltipTrigger>
      <TooltipContent side="left">{label}</TooltipContent>
    </Tooltip>
  )
}

export function FloatingActions() {
  const project = useAppStore((state) => state.project)
  const theme = useAppStore((state) => state.settings?.theme ?? 'dark')
  const logsOpen = useAppStore((state) => state.logsOpen)
  const openProjectFolder = useAppStore((state) => state.openProjectFolder)
  const toggleTheme = useAppStore((state) => state.toggleTheme)

  if (logsOpen) return null

  return (
    <div className="fixed bottom-5 right-5 z-40 flex flex-col gap-2.5">
      <FloatingAction
        label={project ? 'Open project folder' : 'No project open'}
        onClick={() => void openProjectFolder()}
        disabled={!project}
      >
        <FolderOpen className="size-[18px]" />
      </FloatingAction>
      <FloatingAction
        label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
        onClick={() => void toggleTheme()}
      >
        {theme === 'dark' ? <Sun className="size-[18px]" /> : <Moon className="size-[18px]" />}
      </FloatingAction>
    </div>
  )
}
