import { readdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import type { Project } from '@shared/schemas/project'
import { STEP_IDS } from '@shared/project-steps'
import { isTemporaryArtifact, recoverStepStatus, type RecoveryOutputs } from '@shared/recovery'
import { slugifyName } from '@shared/export'
import type { ProjectStore } from './stores/project-store'
import type { SettingsStore } from './stores/settings-store'

async function hasFile(dir: string, name: string): Promise<boolean> {
  try {
    const names = await readdir(dir)
    return names.includes(name)
  } catch {
    return false
  }
}

async function outputsFor(
  project: Project,
  workspaceDir: string,
  outputDir: string
): Promise<RecoveryOutputs> {
  const projectDir = join(workspaceDir, project.id)
  return {
    source: project.source !== null,
    transcription: project.transcription !== null,
    clips: await hasFile(join(projectDir, 'clips'), 'clips.json'),
    studio: await hasFile(join(projectDir, 'clips'), 'cuts.json'),
    captions:
      (await hasFile(join(projectDir, 'captions'), 'clip-1.json')) ||
      (await readdir(join(projectDir, 'captions'))
        .then((names) => names.some((name) => name.endsWith('.json')))
        .catch(() => false)),
    export: await hasFile(join(outputDir, slugifyName(project.name, 60)), 'exports.json')
  }
}

async function removeTemporaryArtifacts(root: string): Promise<void> {
  try {
    const entries = await readdir(root, { recursive: true, withFileTypes: true })
    for (const entry of entries) {
      if (!entry.isFile() || !isTemporaryArtifact(entry.name)) continue
      const parent = (entry as unknown as { parentPath?: string }).parentPath ?? root
      await rm(join(parent, entry.name), { force: true }).catch(() => undefined)
    }
  } catch {
    // Missing folders are fine.
  }
}

export async function recoverProjects(
  projects: ProjectStore,
  settings: SettingsStore
): Promise<void> {
  const workspaceDir = settings.get().workspaceDir
  const outputDir = settings.get().outputDir
  await removeTemporaryArtifacts(workspaceDir)
  await removeTemporaryArtifacts(outputDir)
  const all = await projects.list()
  for (const project of all) {
    const outputs = await outputsFor(project, workspaceDir, outputDir)
    let changed = false
    for (const step of STEP_IDS) {
      const status = project.steps[step]
      const next = recoverStepStatus(step, status, outputs)
      if (next !== status) {
        await projects.setStepStatus(project.id, step, next)
        changed = true
      }
    }
    if (changed) console.log(`[recovery] reset interrupted steps for ${project.id}`)
  }
}
