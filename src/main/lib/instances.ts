import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { dirs, dirSize, ensureDir, safeName } from './paths'
import {
  addInstance,
  getInstance,
  listInstances,
  removeInstance,
  updateInstance
} from './store'
import { prepareInstanceFolders } from './layout'
import { installLoaderEssentials } from './mods'
import { versionIsInstalled } from './installer'
import type { CreateInstanceInput, Instance } from '@shared/types'

const palette = ['#7c5cff', '#22d3ee', '#f472b6', '#34d399', '#fbbf24', '#fb7185', '#a78bfa', '#38bdf8']

export function newId(): string {
  return crypto.randomUUID()
}

export function instances(): Instance[] {
  return listInstances().sort((a, b) => (b.lastPlayed ?? 0) - (a.lastPlayed ?? 0))
}

export async function createInstance(input: CreateInstanceInput): Promise<Instance> {
  if (!input.name?.trim()) throw new Error('Instance name is required.')
  if (!input.mcVersion) throw new Error('Choose a Minecraft version.')
  const id = newId()
  const basePath = input.path?.trim()
    ? path.join(input.path, safeName(input.name))
    : path.join(dirs.instances(), safeName(input.name))
  if (fs.existsSync(basePath) && fs.readdirSync(basePath).length > 0) {
    throw new Error(`The folder ${basePath} already exists and is not empty. Choose another name or location.`)
  }
  ensureDir(basePath)
  const instance: Instance = {
    id,
    name: input.name.trim(),
    mcVersion: input.mcVersion,
    loader: input.loader,
    loaderVersion: input.loaderVersion,
    path: basePath,
    icon: input.icon,
    color: input.color ?? palette[Math.floor(Math.random() * palette.length)],
    minRam: input.minRam ?? 1024,
    maxRam: input.maxRam ?? 4096,
    createdAt: Date.now(),
    playTimeMs: 0,
    installed: false,
    description: input.description ?? ''
  }
  prepareInstanceFolders(instance)
  addInstance(instance)
  // A Fabric instance without Fabric API cannot load a single mod, so bring it and its
  // required dependencies in with the instance instead of making the player fetch it.
  if (instance.loader === 'fabric' || instance.loader === 'quilt') {
    try {
      await installLoaderEssentials(instance)
    } catch (error) {
      // Creating the instance must still succeed when the player is offline.
      console.warn(`[moralta] loader essentials were not installed: ${(error as Error).message}`)
    }
  }
  return instance
}

export function patchInstance(id: string, patch: Partial<Instance>): Instance {
  const updated = updateInstance(id, patch)
  if (!updated) throw new Error('Instance not found.')
  // The folder may have changed, so the kept size is no longer true.
  forgetInstanceSize(id)
  return updated
}

export function deleteInstance(id: string, deleteFiles: boolean): void {
  const instance = getInstance(id)
  if (!instance) return
  forgetInstanceSize(id)
  removeInstance(id)
  if (deleteFiles && fs.existsSync(instance.path)) {
    const root = path.resolve(dirs.root())
    const target = path.resolve(instance.path)
    const insideOwnTree = target === root || target.startsWith(root + path.sep)
    if (insideOwnTree) {
      try {
        fs.rmSync(instance.path, { recursive: true, force: true })
      } catch {
        /* files may be locked by a running game */
      }
    } else {
      // Custom location: only remove the instance metadata, never a user folder outside our tree.
      return
    }
  }
}

export function duplicateInstance(id: string): Instance {
  const source = getInstance(id)
  if (!source) throw new Error('Instance not found.')
  const copyName = `${source.name} Copy`
  const targetPath = path.join(dirs.instances(), `${safeName(copyName)}-${Date.now().toString(36)}`)
  ensureDir(targetPath)
  fs.cpSync(source.path, targetPath, { recursive: true, filter: (src) => !src.includes('logs') })
  const copy: Instance = {
    ...source,
    id: newId(),
    name: copyName,
    path: targetPath,
    createdAt: Date.now(),
    lastPlayed: undefined,
    playTimeMs: 0,
    installed: source.installed
  }
  addInstance(copy)
  return copy
}

export async function instanceState(instance: Instance): Promise<{
  installed: boolean
  sizeBytes: number
  mods: number
  worlds: number
  lastLog?: string
}> {
  const installed = await versionIsInstalled(instance)
  let mods = 0
  let worlds = 0
  try {
    mods = fs.readdirSync(path.join(instance.path, 'mods')).filter((f) => f.endsWith('.jar')).length
  } catch {
    /* no mods folder */
  }
  try {
    worlds = fs
      .readdirSync(path.join(instance.path, 'saves'), { withFileTypes: true })
      .filter((e) => e.isDirectory()).length
  } catch {
    /* no saves folder */
  }
  return { installed, sizeBytes: cachedSize(instance), mods, worlds }
}

// Walking an instance folder is 1 to 3 GB and tens of thousands of files, on the
// main process. Doing that every time the instance page opens freezes the
// window, so the number is measured once and reused for a few minutes.
const SIZE_TTL_MS = 5 * 60 * 1000
const sizeCache = new Map<string, { size: number; at: number }>()

function cachedSize(instance: Instance): number {
  const hit = sizeCache.get(instance.id)
  if (hit && Date.now() - hit.at < SIZE_TTL_MS) return hit.size
  let size = 0
  try {
    size = dirSize(instance.path)
  } catch {
    return hit ? hit.size : 0
  }
  sizeCache.set(instance.id, { size, at: Date.now() })
  return size
}

/** Drop the cached size, for example after the instance was changed or removed. */
export function forgetInstanceSize(id: string): void {
  sizeCache.delete(id)
}

export function paletteColor(index: number): string {
  return palette[index % palette.length]
}
