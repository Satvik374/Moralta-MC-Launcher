import path from 'node:path'
import { ensureDir } from './paths'
import type { Instance } from '@shared/types'

export const folderNames = {
  mods: 'mods',
  resourcepacks: 'resourcepacks',
  shaderpacks: 'shaderpacks',
  saves: 'saves',
  config: 'config',
  logs: 'logs',
  crashReports: 'crash-reports',
  backups: '.moralta-backups'
} as const

export function modsDir(instance: Instance): string {
  return path.join(instance.path, folderNames.mods)
}

export function resourcePacksDir(instance: Instance): string {
  return path.join(instance.path, folderNames.resourcepacks)
}

export function shaderPacksDir(instance: Instance): string {
  return path.join(instance.path, folderNames.shaderpacks)
}

export function savesDir(instance: Instance): string {
  return path.join(instance.path, folderNames.saves)
}

export function crashReportsDir(instance: Instance): string {
  return path.join(instance.path, folderNames.crashReports)
}

export function logsDir(instance: Instance): string {
  return path.join(instance.path, folderNames.logs)
}

export function prepareInstanceFolders(instance: Instance): void {
  for (const name of ['mods', 'resourcepacks', 'shaderpacks', 'saves', 'config', 'logs', 'crash-reports']) {
    ensureDir(path.join(instance.path, name))
  }
}

export function targetFolder(instance: Instance, projectType: string): string {
  if (projectType === 'shader') return shaderPacksDir(instance)
  if (projectType === 'resourcepack') return resourcePacksDir(instance)
  if (projectType === 'datapack') return path.join(instance.path, 'datapacks')
  return modsDir(instance)
}
