import { access, mkdir, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { nanoid } from 'nanoid'
import { AppError } from '@shared/errors'
import {
  applyStepStatus,
  createInitialSteps,
  StepLockedError,
  type StepId,
  type StepStatus
} from '@shared/project-steps'
import { ProjectSchema, type Project, type Source } from '@shared/schemas/project'
import type { UploadMode } from '@shared/schemas/settings'
import { readJsonFile, writeJsonAtomic } from './json-file'

const PROJECT_ID_RE = /^[A-Za-z0-9_-]{6,40}$/

export interface ProjectStoreOptions {
  getWorkspaceDir: () => string
  trashItem: (path: string) => Promise<void>
  getLastProjectId?: () => string | null
  setLastProjectId?: (id: string | null) => Promise<void>
}

export class ProjectStore {
  constructor(private readonly options: ProjectStoreOptions) {}

  async create(name: string): Promise<Project> {
    const cleanName = name.trim()
    if (!cleanName) {
      throw new AppError('INVALID_PROJECT_NAME', 'Project name cannot be empty')
    }

    const workspaceDir = await this.ensureWorkspace()
    const id = nanoid(10)
    const now = new Date().toISOString()
    const project: Project = {
      id,
      name: cleanName.slice(0, 120),
      createdAt: now,
      updatedAt: now,
      source: null,
      transcription: null,
      transcriptionLanguage: 'auto',
      clipsRunId: null,
      uploadModeUsed: null,
      steps: createInitialSteps()
    }

    await mkdir(join(workspaceDir, id), { recursive: true })
    await writeJsonAtomic(this.projectFile(id), project)
    await this.options.setLastProjectId?.(id)
    return project
  }

  async list(): Promise<Project[]> {
    const workspaceDir = await this.ensureWorkspace()
    const entries = await readdir(workspaceDir, { withFileTypes: true })
    const projects: Project[] = []

    for (const entry of entries) {
      if (!entry.isDirectory() || !PROJECT_ID_RE.test(entry.name)) continue
      try {
        const raw = await readJsonFile<unknown>(join(workspaceDir, entry.name, 'project.json'))
        if (!raw) continue
        projects.push(ProjectSchema.parse(raw))
      } catch (error) {
        console.warn(`[projects] skipping unreadable project ${entry.name}`, error)
      }
    }

    return projects.sort(
      (a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt) || a.name.localeCompare(b.name)
    )
  }

  async open(id: string): Promise<Project> {
    const project = await this.get(id)
    await this.options.setLastProjectId?.(id)
    return project
  }

  async get(id: string): Promise<Project> {
    return this.read(id)
  }

  async rename(id: string, name: string): Promise<Project> {
    const cleanName = name.trim()
    if (!cleanName) {
      throw new AppError('INVALID_PROJECT_NAME', 'Project name cannot be empty')
    }
    const project = await this.read(id)
    const updated: Project = {
      ...project,
      name: cleanName.slice(0, 120),
      updatedAt: new Date().toISOString()
    }
    await this.save(updated)
    return updated
  }

  async delete(id: string): Promise<boolean> {
    const directory = await this.directoryFor(id)
    await this.options.trashItem(directory)
    if (this.options.getLastProjectId?.() === id) {
      await this.options.setLastProjectId?.(null)
    }
    return true
  }

  async setStepStatus(id: string, step: StepId, status: StepStatus): Promise<Project> {
    const project = await this.read(id)
    let steps
    try {
      steps = applyStepStatus(project.steps, step, status)
    } catch (error) {
      if (error instanceof StepLockedError) {
        throw new AppError(error.code, error.message)
      }
      throw error
    }

    const updated: Project = {
      ...project,
      steps,
      updatedAt: new Date().toISOString()
    }
    await this.save(updated)
    return updated
  }

  async updateSource(
    id: string,
    source: Source | null,
    uploadModeUsed: UploadMode | null
  ): Promise<Project> {
    const project = await this.read(id)
    const updated: Project = {
      ...project,
      source,
      uploadModeUsed,
      updatedAt: new Date().toISOString()
    }
    await this.save(updated)
    return updated
  }

  /** Removes the source reference and resets the stepper to Source = ready. */
  async clearSource(id: string): Promise<Project> {
    const project = await this.read(id)
    const steps = applyStepStatus(project.steps, 'source', 'ready')
    const updated: Project = {
      ...project,
      source: null,
      uploadModeUsed: null,
      steps,
      updatedAt: new Date().toISOString()
    }
    await this.save(updated)
    return updated
  }

  async updateTranscription(id: string, transcription: Project['transcription']): Promise<Project> {
    const project = await this.read(id)
    const updated: Project = {
      ...project,
      transcription,
      updatedAt: new Date().toISOString()
    }
    await this.save(updated)
    return updated
  }

  async clearTranscription(id: string): Promise<Project> {
    const project = await this.read(id)
    const steps = applyStepStatus(project.steps, 'transcription', 'ready')
    const updated: Project = {
      ...project,
      transcription: null,
      steps,
      updatedAt: new Date().toISOString()
    }
    await this.save(updated)
    return updated
  }

  async setTranscriptionLanguage(
    id: string,
    language: Project['transcriptionLanguage']
  ): Promise<Project> {
    const project = await this.read(id)
    const updated: Project = {
      ...project,
      transcriptionLanguage: language,
      updatedAt: new Date().toISOString()
    }
    await this.save(updated)
    return updated
  }

  async setClipsRunId(id: string, runId: string | null): Promise<Project> {
    const project = await this.read(id)
    const updated: Project = {
      ...project,
      clipsRunId: runId,
      updatedAt: new Date().toISOString()
    }
    await this.save(updated)
    return updated
  }

  async clearClips(id: string): Promise<Project> {
    const project = await this.read(id)
    const steps = applyStepStatus(project.steps, 'clips', 'ready')
    const updated: Project = {
      ...project,
      clipsRunId: null,
      steps,
      updatedAt: new Date().toISOString()
    }
    await this.save(updated)
    return updated
  }

  /** External uploads referenced in place, needed by the MediaServer preview allowlist. */
  async getReferencedSourcePaths(): Promise<string[]> {
    const projects = await this.list()
    return projects
      .filter((project) => project.uploadModeUsed === 'reference' && project.source)
      .map((project) => project.source?.path)
      .filter((path): path is string => Boolean(path))
  }

  async directoryFor(id: string): Promise<string> {
    if (!PROJECT_ID_RE.test(id)) {
      throw new AppError('INVALID_PROJECT_ID', 'Invalid project id')
    }
    const directory = join(this.options.getWorkspaceDir(), id)
    try {
      await access(directory)
    } catch {
      throw new AppError('PROJECT_NOT_FOUND', `Project "${id}" was not found`)
    }
    return directory
  }

  private async read(id: string): Promise<Project> {
    const raw = await readJsonFile<unknown>(this.projectFile(id))
    if (!raw) {
      throw new AppError('PROJECT_NOT_FOUND', `Project "${id}" was not found`)
    }
    const parsed = ProjectSchema.safeParse(raw)
    if (!parsed.success) {
      throw new AppError('PROJECT_INVALID', `Project "${id}" has an invalid project.json`)
    }
    return parsed.data
  }

  private async save(project: Project): Promise<void> {
    await writeJsonAtomic(this.projectFile(project.id), project)
  }

  private projectFile(id: string): string {
    if (!PROJECT_ID_RE.test(id)) {
      throw new AppError('INVALID_PROJECT_ID', 'Invalid project id')
    }
    return join(this.options.getWorkspaceDir(), id, 'project.json')
  }

  private async ensureWorkspace(): Promise<string> {
    const workspaceDir = this.options.getWorkspaceDir()
    await mkdir(workspaceDir, { recursive: true })
    return workspaceDir
  }
}
