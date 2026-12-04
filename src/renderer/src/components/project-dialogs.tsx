import { useState, type FormEvent } from 'react'
import { FolderPlus, Pencil, Trash2 } from 'lucide-react'
import { useAppStore } from '@renderer/stores/app-store'
import { Button } from '@renderer/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@renderer/components/ui/dialog'
import { Input } from '@renderer/components/ui/input'

interface DialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function NewProjectDialog({ open, onOpenChange }: DialogProps) {
  if (!open) return null
  return <NewProjectDialogBody onOpenChange={onOpenChange} />
}

function NewProjectDialogBody({ onOpenChange }: Pick<DialogProps, 'onOpenChange'>) {
  const createProject = useAppStore((state) => state.createProject)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault()
    const clean = name.trim()
    if (!clean || busy) return
    setBusy(true)
    const ok = await createProject(clean)
    setBusy(false)
    if (ok) onOpenChange(false)
  }

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[440px]">
        <DialogHeader>
          <div className="mb-1 flex items-center gap-2.5">
            <span className="grid size-8 place-items-center rounded-xl border border-border/60 bg-muted/40 text-accent">
              <FolderPlus className="size-4" />
            </span>
            <DialogTitle>New project</DialogTitle>
          </div>
          <DialogDescription>
            Creates a folder with its own project.json. All five steps start fresh.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={(event) => void submit(event)} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="new-project-name" className="text-[11px] font-medium">
              Project name
            </label>
            <Input
              id="new-project-name"
              autoFocus
              value={name}
              maxLength={120}
              onChange={(event) => setName(event.target.value)}
              placeholder="e.g. The Diary of a CEO — episode 412"
              className="h-10"
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={!name.trim() || busy}>
              {busy ? 'Creating…' : 'Create project'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function RenameProjectDialog({ open, onOpenChange }: DialogProps) {
  if (!open) return null
  return <RenameProjectDialogBody onOpenChange={onOpenChange} />
}

function RenameProjectDialogBody({ onOpenChange }: Pick<DialogProps, 'onOpenChange'>) {
  const project = useAppStore((state) => state.project)
  const renameProject = useAppStore((state) => state.renameProject)
  const [name, setName] = useState(project?.name ?? '')
  const [busy, setBusy] = useState(false)

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault()
    const clean = name.trim()
    if (!clean || busy || !project) return
    setBusy(true)
    const ok = await renameProject(clean)
    setBusy(false)
    if (ok) onOpenChange(false)
  }

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[440px]">
        <DialogHeader>
          <div className="mb-1 flex items-center gap-2.5">
            <span className="grid size-8 place-items-center rounded-xl border border-border/60 bg-muted/40 text-accent">
              <Pencil className="size-4" />
            </span>
            <DialogTitle>Rename project</DialogTitle>
          </div>
          <DialogDescription>
            The folder and project id stay the same; only the display name changes.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={(event) => void submit(event)} className="space-y-4">
          <Input
            autoFocus
            value={name}
            maxLength={120}
            onChange={(event) => setName(event.target.value)}
            placeholder="Project name"
            className="h-10"
          />
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={!name.trim() || busy}>
              {busy ? 'Saving…' : 'Save name'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function DeleteProjectDialog({ open, onOpenChange }: DialogProps) {
  if (!open) return null
  return <DeleteProjectDialogBody onOpenChange={onOpenChange} />
}

function DeleteProjectDialogBody({ onOpenChange }: Pick<DialogProps, 'onOpenChange'>) {
  const project = useAppStore((state) => state.project)
  const deleteProject = useAppStore((state) => state.deleteProject)
  const [busy, setBusy] = useState(false)

  const confirm = async (): Promise<void> => {
    if (busy || !project) return
    setBusy(true)
    const ok = await deleteProject()
    setBusy(false)
    if (ok) onOpenChange(false)
  }

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[440px]">
        <DialogHeader>
          <div className="mb-1 flex items-center gap-2.5">
            <span className="grid size-8 place-items-center rounded-xl border border-[rgba(239,107,107,0.25)] bg-[rgba(239,107,107,0.08)] text-[var(--danger)]">
              <Trash2 className="size-4" />
            </span>
            <DialogTitle>Delete project?</DialogTitle>
          </div>
          <DialogDescription>
            “{project?.name ?? 'This project'}” will be moved to the macOS Trash, including its
            project.json and media. You can restore it from the Trash.
          </DialogDescription>
        </DialogHeader>
        <div className="rounded-lg border border-border/60 bg-background/30 px-3 py-2 font-mono text-[10px] text-muted-foreground">
          ~/ClipForge/projects/{project?.id ?? '…'}
        </div>
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            type="button"
            variant="destructive"
            disabled={busy || !project}
            onClick={() => void confirm()}
          >
            {busy ? 'Moving…' : 'Move to Trash'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
