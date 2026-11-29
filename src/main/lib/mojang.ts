import fs from 'node:fs'
import path from 'node:path'
import { dirs, ensureDir, readJson, writeJson } from './paths'
import { fetchJson } from './http'
import type { McVersion } from '@shared/types'

export interface Rule {
  action: 'allow' | 'disallow'
  os?: { name?: string; arch?: string; version?: string }
  features?: Record<string, boolean>
}

export interface LibraryDownload {
  path: string
  url: string
  sha1: string
  size: number
}

export interface Library {
  name: string
  downloads?: {
    artifact?: LibraryDownload
    classifiers?: Record<string, LibraryDownload>
  }
  natives?: Record<string, string>
  rules?: Rule[]
  extract?: { exclude?: string[] }
  url?: string
}

type ArgEntry = string | { rules?: Rule[]; value: string | string[] }

export interface VersionJson {
  id: string
  type?: string
  inheritsFrom?: string
  mainClass: string
  assetIndex?: { id: string; url: string; sha1: string; size: number; totalSize?: number }
  assets?: string
  downloads?: {
    client?: { url: string; sha1: string; size: number }
    server?: { url: string; sha1: string; size: number }
  }
  libraries?: Library[]
  arguments?: { game: ArgEntry[]; jvm: ArgEntry[] }
  minecraftArguments?: string
  javaVersion?: { component: string; majorVersion: number }
  logging?: { client?: { argument: string; file: { id: string; url: string; sha1: string; size: number } } }
  releaseTime?: string
  complianceLevel?: number
  time?: string
}

export interface ManifestEntry {
  id: string
  type: string
  url: string
  time: string
  releaseTime: string
  sha1: string
  complianceLevel?: number
}

interface ManifestResponse {
  latest: { release: string; snapshot: string }
  versions: ManifestEntry[]
}

const MANIFEST_URL = 'https://launchermeta.mojang.com/mc/game/version_manifest_v2.json'
const manifestCache = (): string => path.join(dirs.meta(), 'version_manifest_v2.json')

let memoManifest: ManifestResponse | null = null

export async function getVersionManifest(force = false): Promise<ManifestResponse> {
  if (memoManifest && !force) return memoManifest
  ensureDir(dirs.meta())
  const file = manifestCache()
  if (!force && fs.existsSync(file)) {
    const stat = fs.statSync(file)
    if (Date.now() - stat.mtimeMs < 1000 * 60 * 30) {
      const cached = readJson<ManifestResponse | null>(file, null)
      if (cached?.versions?.length) {
        memoManifest = cached
        return cached
      }
    }
  }
  const fresh = await fetchJson<ManifestResponse>(MANIFEST_URL)
  writeJson(file, fresh)
  memoManifest = fresh
  return fresh
}

export async function listMcVersions(includeSnapshots: boolean): Promise<McVersion[]> {
  const manifest = await getVersionManifest()
  return manifest.versions
    .filter((v) => includeSnapshots || v.type === 'release')
    .map((v) => ({ id: v.id, type: v.type, releaseTime: v.releaseTime }))
}

function versionCacheFile(id: string): string {
  return path.join(dirs.meta(), 'versions', `${id}.json`)
}

export async function getBaseVersionJson(id: string): Promise<VersionJson> {
  const cached = versionCacheFile(id)
  if (fs.existsSync(cached)) {
    const parsed = readJson<VersionJson | null>(cached, null)
    if (parsed?.id) return parsed
  }
  // Loader profiles (Fabric, Quilt, Forge, NeoForge, OptiFine) are written by the
  // installers under versions/<id>/<id>.json. Those are not Minecraft versions in
  // the Mojang manifest, so they have to be found here before the manifest lookup.
  const installed = path.join(dirs.root(), 'versions', id, `${id}.json`)
  if (fs.existsSync(installed)) {
    const parsed = readJson<VersionJson | null>(installed, null)
    if (parsed?.id) return parsed
  }
  const manifest = await getVersionManifest()
  const entry = manifest.versions.find((v) => v.id === id)
  if (!entry) throw new Error(`Minecraft version "${id}" was not found in the Mojang manifest.`)
  const json = await fetchJson<VersionJson>(entry.url)
  ensureDir(path.dirname(cached))
  writeJson(cached, json)
  return json
}

export async function resolveVersionChain(id: string): Promise<VersionJson & { chain: string[] }> {
  const chain: VersionJson[] = []
  let current: VersionJson | null = await getBaseVersionJson(id)
  const seen = new Set<string>()
  while (current) {
    if (seen.has(current.id)) break
    seen.add(current.id)
    chain.push(current)
    current = current.inheritsFrom ? await getBaseVersionJson(current.inheritsFrom) : null
  }
  // Merge from the oldest parent to the newest child.
  const ordered = [...chain].reverse()
  const merged: VersionJson & { chain: string[] } = {
    id: ordered[ordered.length - 1].id,
    mainClass: '',
    chain: chain.map((c) => c.id)
  }
  for (const part of ordered) {
    merged.mainClass = part.mainClass || merged.mainClass
    merged.assetIndex = part.assetIndex ?? merged.assetIndex
    merged.assets = part.assets ?? merged.assets
    merged.downloads = { ...(merged.downloads ?? {}), ...(part.downloads ?? {}) }
    merged.javaVersion = part.javaVersion ?? merged.javaVersion
    merged.logging = part.logging ?? merged.logging
    merged.type = part.type ?? merged.type
    merged.releaseTime = part.releaseTime ?? merged.releaseTime
    merged.minecraftArguments = part.minecraftArguments ?? merged.minecraftArguments
    merged.inheritsFrom = part.inheritsFrom
    if (part.arguments) {
      merged.arguments = merged.arguments ?? { game: [], jvm: [] }
      merged.arguments.game.push(...(part.arguments.game ?? []))
      merged.arguments.jvm.push(...(part.arguments.jvm ?? []))
    }
    if (part.libraries) {
      merged.libraries = [...(merged.libraries ?? []), ...part.libraries]
    }
  }
  return merged
}

export function mavenPathFromName(name: string): string {
  const parts = name.split(':')
  const [group, artifact, version, classifier] = parts
  const groupPath = group.replace(/\./g, '/')
  const fileName = `${artifact}-${version}${classifier ? `-${classifier}` : ''}.jar`
  return `${groupPath}/${artifact}/${version}/${fileName}`
}

export function currentOsName(): 'windows' | 'osx' | 'linux' {
  if (process.platform === 'win32') return 'windows'
  if (process.platform === 'darwin') return 'osx'
  return 'linux'
}

export function currentArch(): string {
  if (process.arch === 'ia32') return 'x86'
  return process.arch === 'arm64' ? 'arm64' : 'x64'
}

export function rulesAllow(rules: Rule[] | undefined, features: Record<string, boolean> = {}): boolean {
  if (!rules || rules.length === 0) return true
  let allowed = false
  for (const rule of rules) {
    let matches = true
    if (rule.os) {
      if (rule.os.name && rule.os.name !== currentOsName()) matches = false
      if (rule.os.arch && rule.os.arch !== currentArch()) matches = false
    }
    if (rule.features) {
      for (const [key, value] of Object.entries(rule.features)) {
        if ((features[key] ?? false) !== value) matches = false
      }
    }
    if (matches) allowed = rule.action === 'allow'
  }
  return allowed
}

export function classifierForOs(lib: Library): string | undefined {
  if (!lib.natives) return undefined
  const template = lib.natives[currentOsName()]
  if (!template) return undefined
  return template.replace('${arch}', currentArch() === 'x86' ? '32' : '64')
}
