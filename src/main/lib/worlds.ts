import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import AdmZip from 'adm-zip'
import { extractZipSafely, replaceDirFromZip } from './archive'
import { readNbtFile, writeNbtFile } from './nbt'
import { savesDir } from './layout'
import { dirs, dirSize, ensureDir, safeName, timestampName } from './paths'
import { addBackup, listBackups, removeBackupRecord } from './store'
import type { BackupInfo, Instance, WorldInfo } from '@shared/types'

function levelDat(folder: string): Record<string, unknown> | null {
  const file = path.join(folder, 'level.dat')
  if (!fs.existsSync(file)) return null
  const root = readNbtFile(file)
  return (root?.Data as Record<string, unknown>) ?? null
}

function displayGameType(raw: unknown): string {
  const map: Record<string, string> = { '0': 'Survival', '1': 'Creative', '2': 'Adventure', '3': 'Spectator' }
  return map[String(raw ?? '0')] ?? 'Survival'
}

function displayDifficulty(raw: unknown): string {
  const map: Record<string, string> = { '0': 'Peaceful', '1': 'Easy', '2': 'Normal', '3': 'Hard' }
  return map[String(raw ?? '2')] ?? 'Normal'
}

export function listWorlds(instance: Instance): WorldInfo[] {
  const dir = savesDir(instance)
  if (!fs.existsSync(dir)) return []
  const backups = listBackups().filter((b) => b.kind === 'world' && b.worldFolder)
  const worlds: WorldInfo[] = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue
    const folder = path.join(dir, entry.name)
    const data = levelDat(folder)
    const version = (data?.Version as Record<string, unknown> | undefined)?.Name
    const seed = data?.RandomSeed
    worlds.push({
      folder: entry.name,
      name: data ? String(data.LevelName ?? entry.name) : entry.name,
      lastPlayed: data ? Number(data.LastPlayed ?? 0) || undefined : undefined,
      sizeBytes: dirSize(folder),
      version: version ? String(version) : undefined,
      seed: seed !== undefined && seed !== null ? String(seed) : undefined,
      gameType: displayGameType(data?.GameType),
      difficulty: displayDifficulty(data?.Difficulty),
      hardcore: Boolean(data?.hardcore ?? data?.Hardcore ?? 0) || Number(data?.hardcore ?? 0) > 0,
      hasIcon: fs.existsSync(path.join(folder, 'icon.png')),
      backups: backups.filter((b) => b.instanceId === instance.id && b.worldFolder === entry.name).map((b) => b
      )
    })
  }
  return worlds.sort((a, b) => (b.lastPlayed ?? 0) - (a.lastPlayed ?? 0))
}

export function backupWorld(instance: Instance, worldFolder?: string, label = 'manual'): BackupInfo[] {
  const sourceDir = savesDir(instance)
  if (!fs.existsSync(sourceDir)) return []
  const targets = worldFolder
    ? [worldFolder]
    : fs.readdirSync(sourceDir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name)
  const created: BackupInfo[] = []
  for (const folder of targets) {
    const full = path.join(sourceDir, folder)
    if (!fs.existsSync(full)) continue
    const file = path.join(dirs.backups(), `${safeName(instance.name)}-${safeName(folder)}-${timestampName('', '.zip').replace(/^-/, '')}`)
    ensureDir(dirs.backups())
    const zip = new AdmZip()
    zip.addLocalFolder(full)
    zip.writeZip(file)
    const entry: BackupInfo = {
      id: crypto.randomUUID(),
      file,
      instanceId: instance.id,
      worldFolder: folder,
      kind: 'world',
      createdAt: Date.now(),
      sizeBytes: fs.statSync(file).size,
      label
    }
    addBackup(entry)
    created.push(entry)
  }
  return created
}

export function restoreWorld(instance: Instance, backupId: string): void {
  const backup = listBackups().find((b) => b.id === backupId)
  if (!backup) throw new Error('Backup not found.')
  if (!fs.existsSync(backup.file)) throw new Error('The backup archive is missing from disk.')
  const targetName = backup.worldFolder ?? path.basename(backup.file, '.zip')
  const target = path.join(savesDir(instance), targetName)
  if (fs.existsSync(target)) {
    const safety = path.join(dirs.backups(), `${safeName(instance.name)}-${safeName(targetName)}-replaced-${Date.now()}.zip`)
    const zip = new AdmZip()
    zip.addLocalFolder(target)
    zip.writeZip(safety)
  }
  // Validates and stages the archive first; the existing world is only
  // replaced once the backup has extracted cleanly.
  replaceDirFromZip(backup.file, target)
}

export function deleteWorld(instance: Instance, folder: string): void {
  const target = path.join(savesDir(instance), folder)
  const root = path.resolve(savesDir(instance))
  if (!path.resolve(target).startsWith(root)) throw new Error('Refusing to delete a folder outside the saves directory.')
  fs.rmSync(target, { recursive: true, force: true })
}

export function renameWorld(instance: Instance, folder: string, newName: string): void {
  const target = path.join(savesDir(instance), folder)
  if (!fs.existsSync(target)) throw new Error('World not found.')
  const levelFile = path.join(target, 'level.dat')
  const root = readNbtFile(levelFile)
  if (root) {
    const data = root.Data as Record<string, unknown>
    data.LevelName = newName
    writeNbtFile(levelFile, root)
  }
}

export function duplicateWorld(instance: Instance, folder: string): string {
  const source = path.join(savesDir(instance), folder)
  if (!fs.existsSync(source)) throw new Error('World not found.')
  let target = `${source}-copy`
  let counter = 2
  while (fs.existsSync(target)) target = `${source}-copy-${counter++}`
  fs.cpSync(source, target, { recursive: true })
  return path.basename(target)
}

export function exportWorld(instance: Instance, folder: string, destination: string): string {
  const source = path.join(savesDir(instance), folder)
  if (!fs.existsSync(source)) throw new Error('World not found.')
  ensureDir(path.dirname(destination))
  const zip = new AdmZip()
  zip.addLocalFolder(source)
  zip.writeZip(destination)
  return destination
}

export function importWorld(instance: Instance, file: string): string {
  const saves = ensureDir(savesDir(instance))
  const baseName = safeName(path.basename(file, path.extname(file)))
  let target = path.join(saves, baseName)
  let counter = 2
  while (fs.existsSync(target)) target = path.join(saves, `${baseName}-${counter++}`)
  ensureDir(target)
  if (file.toLowerCase().endsWith('.zip')) {
    try {
      extractZipSafely(file, target)
    } catch (error) {
      fs.rmSync(target, { recursive: true, force: true })
      throw error
    }
    // Handle archives that wrap the world in one folder.
    const entries = fs.readdirSync(target, { withFileTypes: true })
    if (entries.length === 1 && entries[0].isDirectory() && fs.existsSync(path.join(target, entries[0].name, 'level.dat'))) {
      const inner = path.join(target, entries[0].name)
      for (const child of fs.readdirSync(inner)) {
        fs.renameSync(path.join(inner, child), path.join(target, child))
      }
      fs.rmdirSync(inner)
    }
  } else {
    fs.rmSync(target, { recursive: true, force: true })
    fs.cpSync(file, target, { recursive: true })
  }
  return target
}

export function deleteBackup(id: string): void {
  const backup = listBackups().find((b) => b.id === id)
  if (!backup) return
  fs.rmSync(backup.file, { force: true })
  removeBackupRecord(id)
}

export function allBackups(): BackupInfo[] {
  return listBackups()
}

export function worldScreenshot(instance: Instance, folder: string): string | null {
  const file = path.join(savesDir(instance), folder, 'icon.png')
  if (!fs.existsSync(file)) return null
  return `data:image/png;base64,${fs.readFileSync(file).toString('base64')}`
}
