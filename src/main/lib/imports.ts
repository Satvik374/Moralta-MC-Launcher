import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import AdmZip from 'adm-zip'
import type { Dirent } from 'node:fs'
import { readJson, dirSize, ensureDir } from './paths'
import { createInstance, instances } from './instances'
import { listMcVersions } from './mojang'
import { emitProgress } from './bus'
import type {
  DetectedImportInstance,
  DetectedLauncher,
  ImportResult,
  ImportedInstanceSummary,
  Instance,
  LoaderKind
} from '@shared/types'

/* -------------------------------------------------------------------------
 * Detection: find the Minecraft installations other launchers left on disk.
 * Nothing is read from the network and nothing is modified until import runs.
 * ---------------------------------------------------------------------- */

type LauncherKind = DetectedLauncher['kind']

interface LauncherRoot {
  dir: string
  kind: LauncherKind
}

interface LauncherSpec {
  id: string
  name: string
  roots: () => LauncherRoot[]
}

interface InstanceMeta {
  mcVersion?: string
  loader?: LoaderKind
  loaderVersion?: string
}

const home = (): string => os.homedir()
const appData = (): string => process.env.APPDATA ?? path.join(home(), 'AppData', 'Roaming')
const appSupport = (): string => path.join(home(), 'Library', 'Application Support')
const sharedData = (): string =>
  process.platform === 'darwin' ? appSupport() : path.join(home(), '.local', 'share')

/** Every place a launcher keeps its game folders on the current OS. */
function launcherSpecs(): LauncherSpec[] {
  const win = process.platform === 'win32'
  const mac = process.platform === 'darwin'
  const shared = sharedData()
  const vanilla = win
    ? path.join(appData(), '.minecraft')
    : mac
      ? path.join(appSupport(), 'minecraft')
      : path.join(home(), '.minecraft')

  const multi: { id: string; name: string; dirs: string[] }[] = [
    {
      id: 'prism',
      name: 'Prism Launcher',
      dirs: [
        win ? path.join(appData(), 'PrismLauncher', 'instances') : path.join(shared, 'PrismLauncher', 'instances'),
        path.join(home(), '.var', 'app', 'org.prismlauncher.PrismLauncher', 'data', 'PrismLauncher', 'instances')
      ]
    },
    {
      id: 'polymc',
      name: 'PolyMC',
      dirs: [win ? path.join(appData(), 'PolyMC', 'instances') : path.join(shared, 'PolyMC', 'instances')]
    },
    {
      id: 'multimc',
      name: 'MultiMC',
      dirs: [
        win ? path.join(appData(), 'MultiMC', 'instances') : path.join(shared, 'multimc', 'instances'),
        path.join(shared, 'MultiMC', 'instances')
      ]
    },
    {
      id: 'atlauncher',
      name: 'ATLauncher',
      dirs: [path.join(win ? appData() : shared, 'ATLauncher', 'instances')]
    },
    {
      id: 'sklauncher',
      name: 'SKLauncher',
      // 4.0 moved instances out of .minecraft into the launcher's own folder.
      // 3.2 keeps everything in .minecraft, which the Minecraft Launcher entry covers.
      dirs: [
        win ? path.join(appData(), '.sklauncher', 'instances') : mac ? path.join(appSupport(), 'sklauncher', 'instances') : path.join(home(), '.sklauncher', 'instances')
      ]
    },
    {
      id: 'gdlauncher',
      name: 'GDLauncher',
      dirs: [
        path.join(appData(), 'gdlauncher_next', 'instances'),
        path.join(appData(), '.gdlauncher', 'instances')
      ]
    },
    {
      id: 'modrinth',
      name: 'Modrinth App',
      dirs: [path.join(appData(), 'com.modrinth.theseus', 'profiles')]
    },
    {
      id: 'curseforge',
      name: 'CurseForge',
      dirs: [
        path.join(home(), 'curseforge', 'minecraft', 'Instances'),
        path.join(home(), 'Documents', 'curseforge', 'minecraft', 'Instances'),
        path.join(appData(), 'CurseForge', 'minecraft', 'Instances')
      ]
    },
    {
      id: 'technic',
      name: 'Technic Launcher',
      dirs: [path.join(appData(), '.technic', 'modpacks')]
    }
  ]

  return [
    { id: 'vanilla', name: 'Minecraft Launcher', roots: () => [{ dir: vanilla, kind: 'single' }] },
    ...multi.map((launcher) => ({
      id: launcher.id,
      name: launcher.name,
      roots: (): LauncherRoot[] => launcher.dirs.map((dir) => ({ dir, kind: 'instance-based' as const }))
    }))
  ]
}

const CONTENT_MARKERS = [
  'versions',
  'mods',
  'config',
  'resourcepacks',
  'shaderpacks',
  'options.txt',
  'mmc-pack.json',
  'minecraftinstance.json',
  'profile.json'
]

/** A folder counts as a game install when at least one marker exists inside it. */
function looksLikeGameDir(dir: string): boolean {
  return CONTENT_MARKERS.some((marker) => fs.existsSync(path.join(dir, marker)))
}

function subdirectories(dir: string): string[] {
  try {
    return fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
      .map((entry) => path.join(dir, entry.name))
  } catch {
    return []
  }
}

function countEntries(dir: string, test: (entry: Dirent) => boolean): number {
  try {
    return fs.readdirSync(dir, { withFileTypes: true }).filter(test).length
  } catch {
    return 0
  }
}

const isArchive = (entry: Dirent): boolean => entry.isFile() && /\.(zip|jar)$/i.test(entry.name)

function countPacks(dir: string): number {
  try {
    return fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((entry) => isArchive(entry) || (entry.isDirectory() && fs.existsSync(path.join(dir, entry.name, 'pack.mcmeta'))))
      .length
  } catch {
    return 0
  }
}

/* ---------------------------- metadata reading ---------------------------- */

const mmcLoaderByUid: Record<string, LoaderKind> = {
  'net.minecraftforge': 'forge',
  'net.neoforged': 'neoforge',
  'net.fabricmc.fabric-loader': 'fabric',
  'org.quiltmc.quilt-loader': 'quilt',
  optifine: 'optifine'
}

function asLoader(value: unknown): LoaderKind | undefined {
  if (typeof value !== 'string') return undefined
  const lower = value.toLowerCase()
  if (lower.includes('neoforge')) return 'neoforge'
  if (lower.includes('forge')) return 'forge'
  if (lower.includes('quilt')) return 'quilt'
  if (lower.includes('fabric')) return 'fabric'
  if (lower.includes('optifine')) return 'optifine'
  if (lower === 'vanilla' || lower === 'minecraft') return 'vanilla'
  return undefined
}

/** `forge-47.2.0`, `fabric-0.15.11` and friends carry both loader and version. */
function parseLoaderString(value: unknown): { loader?: LoaderKind; version?: string } {
  if (typeof value !== 'string') return {}
  return { loader: asLoader(value), version: value.match(/(\d+(?:\.\d+)+)/)?.[1] }
}

function readString(source: Record<string, unknown>, keys: string[]): string | undefined {
  for (const key of keys) {
    const value = source[key]
    if (typeof value === 'string' && value.trim()) return value.trim()
  }
  return undefined
}

function readInstanceMeta(dir: string, gameDir: string = dir): InstanceMeta {
  const meta: InstanceMeta = {}

  const mmcPack = readJson<{ components?: { uid?: string; version?: string }[] } | null>(
    path.join(dir, 'mmc-pack.json'),
    null
  )
  for (const component of mmcPack?.components ?? []) {
    const uid = component.uid?.toLowerCase() ?? ''
    if (uid === 'net.minecraft') meta.mcVersion ??= component.version
    const loader = mmcLoaderByUid[uid]
    if (loader && !meta.loader) {
      meta.loader = loader
      meta.loaderVersion = component.version
    }
  }

  const curse = readJson<Record<string, unknown> | null>(path.join(dir, 'minecraftinstance.json'), null)
  if (curse) {
    meta.mcVersion ??= readString(curse, ['gameVersion', 'minecraftVersion'])
    const base = curse.baseModLoader
    const parsed =
      base && typeof base === 'object'
        ? parseLoaderString((base as Record<string, unknown>).name)
        : parseLoaderString(base)
    meta.loader ??= parsed.loader
    meta.loaderVersion ??= parsed.version
  }

  const modrinth = readJson<Record<string, unknown> | null>(path.join(dir, 'profile.json'), null)
  if (modrinth) {
    meta.mcVersion ??= readString(modrinth, ['game_version', 'gameVersion'])
    meta.loader ??= asLoader(modrinth.loader)
    const loaderVersion = modrinth.loader_version
    if (typeof loaderVersion === 'string') meta.loaderVersion ??= loaderVersion
    else if (loaderVersion && typeof loaderVersion === 'object') {
      meta.loaderVersion ??= readString(loaderVersion as Record<string, unknown>, ['id', 'version'])
    }
  }

  // ATLauncher and GDLauncher store a flatter instance.json; read whatever is there.
  const generic = readJson<Record<string, unknown> | null>(path.join(dir, 'instance.json'), null)
  if (generic) {
    meta.mcVersion ??= readString(generic, ['gameVersion', 'game_version', 'mcVersion', 'minecraftVersion'])
    const loaderField = generic.loader ?? generic.modLoader ?? generic.loaderType ?? generic.baseModLoader
    if (typeof loaderField === 'string') {
      const parsed = parseLoaderString(loaderField)
      meta.loader ??= parsed.loader
      meta.loaderVersion ??= parsed.version
    } else if (loaderField && typeof loaderField === 'object') {
      const record = loaderField as Record<string, unknown>
      meta.loader ??= asLoader(record.loaderType ?? record.name ?? record.type)
      meta.loaderVersion ??= readString(record, ['loaderVersion', 'version', 'id'])
    }
  }

  // Wrapped instances keep mods in the game folder, metadata beside it.
  if (!meta.loader) meta.loader = guessLoaderFromJars(dir) ?? guessLoaderFromJars(gameDir) ?? 'vanilla'
  return meta
}

/** Last resort for launchers that keep no metadata: the jars say which loader made them. */
function guessLoaderFromJars(dir: string): LoaderKind | undefined {
  const mods = path.join(dir, 'mods')
  let jars: string[] = []
  try {
    jars = fs
      .readdirSync(mods)
      .filter((file) => file.endsWith('.jar'))
      .slice(0, 3)
  } catch {
    return undefined
  }
  for (const jar of jars) {
    try {
      const names = new AdmZip(path.join(mods, jar)).getEntries().map((entry) => entry.entryName)
      if (names.includes('fabric.mod.json')) return 'fabric'
      if (names.includes('quilt.mod.json')) return 'quilt'
      if (names.includes('META-INF/neoforge.mods.toml')) return 'neoforge'
      if (names.includes('META-INF/mods.toml')) return 'forge'
    } catch {
      /* unreadable jar: try the next one */
    }
  }
  return undefined
}

/**
 * Launchers that wrap their game folder keep it beside the metadata (SKLauncher 4.0,
 * GDLauncher's `instance/`). Accept the instance folder itself or a nested game dir.
 */
function resolveGameDir(dir: string): string | undefined {
  if (looksLikeGameDir(dir)) return dir
  for (const nested of ['minecraft', 'instance', '.minecraft']) {
    const candidate = path.join(dir, nested)
    if (fs.existsSync(candidate) && looksLikeGameDir(candidate)) return candidate
  }
  return undefined
}

function inspectInstance(gameDir: string, name: string, metaDir: string = gameDir): DetectedImportInstance {
  const dir = gameDir
  const meta = readInstanceMeta(metaDir, gameDir)
  const mods = countEntries(path.join(dir, 'mods'), (entry) => entry.isFile() && /\.jar(\.disabled)?$/i.test(entry.name))
  const resourcepacks = countPacks(path.join(dir, 'resourcepacks'))
  const shaderpacks = countPacks(path.join(dir, 'shaderpacks'))
  const configs = countEntries(path.join(dir, 'config'), (entry) => entry.isFile())
  const sizeBytes =
    dirSize(path.join(dir, 'mods')) +
    dirSize(path.join(dir, 'resourcepacks')) +
    dirSize(path.join(dir, 'shaderpacks')) +
    dirSize(path.join(dir, 'config'))
  return {
    key: name,
    name,
    sourcePath: dir,
    mcVersion: meta.mcVersion,
    loader: meta.loader ?? 'vanilla',
    loaderVersion: meta.loaderVersion,
    counts: { mods, resourcepacks, shaderpacks, configs },
    sizeBytes
  }
}

export function detectLaunchers(): DetectedLauncher[] {
  const detected: DetectedLauncher[] = []
  for (const spec of launcherSpecs()) {
    for (const root of spec.roots()) {
      if (!fs.existsSync(root.dir)) continue
      let found: DetectedImportInstance[] = []
      if (root.kind === 'single') {
        if (looksLikeGameDir(root.dir)) found = [inspectInstance(root.dir, 'Default profile')]
      } else {
        found = subdirectories(root.dir).flatMap((folder) => {
          const gameDir = resolveGameDir(folder)
          return gameDir ? [inspectInstance(gameDir, path.basename(folder), folder)] : []
        })
      }
      if (!found.length) continue
      detected.push({
        id: `${spec.id}::${root.dir}`,
        name: spec.name,
        path: root.dir,
        kind: root.kind,
        instances: found,
        totalBytes: found.reduce((sum, instance) => sum + instance.sizeBytes, 0)
      })
    }
  }
  return detected
}

/* -------------------------------- importing -------------------------------- */

const ROOT_FILES = ['options.txt', 'optionsof.txt', 'optionsshaders.txt', 'servers.dat']
const CATEGORIES = ['mods', 'resourcepacks', 'shaderpacks', 'config'] as const

interface PlannedFile {
  from: string
  to: string
  size: number
}

function planCopy(from: string, to: string, out: PlannedFile[]): void {
  let entries: Dirent[]
  try {
    entries = fs.readdirSync(from, { withFileTypes: true })
  } catch {
    return
  }
  for (const entry of entries) {
    const source = path.join(from, entry.name)
    const target = path.join(to, entry.name)
    if (entry.isDirectory()) planCopy(source, target, out)
    else if (entry.isFile()) {
      let size = 0
      try {
        size = fs.statSync(source).size
      } catch {
        /* unreadable file: copy will fail and be reported */
      }
      out.push({ from: source, to: target, size })
    }
  }
}

async function releaseVersions(): Promise<string[]> {
  try {
    return (await listMcVersions(false)).map((version) => version.id)
  } catch {
    return []
  }
}

/**
 * Some launchers (SKLauncher 4.0 among them) keep no version metadata next to an
 * instance, but players name profiles after the version — "Fabric 1.21.1" — so read
 * a recognised version out of the name before assuming the newest release.
 */
function versionFromName(name: string, known: Set<string>): string | undefined {
  for (const candidate of name.match(/\d+\.\d+(?:\.\d+)?/g) ?? []) {
    if (known.has(candidate)) return candidate
  }
  return undefined
}

function uniqueName(base: string, taken: Set<string>): string {
  const trimmed = base.trim() || 'Imported instance'
  if (!taken.has(trimmed.toLowerCase())) return trimmed
  let suffix = 2
  while (taken.has(`${trimmed} ${suffix}`.toLowerCase())) suffix += 1
  return `${trimmed} ${suffix}`
}

async function copyInstanceData(
  source: DetectedImportInstance,
  instance: Instance,
  progress: { id: string; label: string }
): Promise<{ copied: number; bytes: number; failed: string[] }> {
  const plan: PlannedFile[] = []
  for (const category of CATEGORIES) {
    planCopy(path.join(source.sourcePath, category), path.join(instance.path, category), plan)
  }
  for (const file of ROOT_FILES) {
    const from = path.join(source.sourcePath, file)
    if (!fs.existsSync(from)) continue
    let size = 0
    try {
      size = fs.statSync(from).size
    } catch {
      /* ignore */
    }
    plan.push({ from, to: path.join(instance.path, file), size })
  }

  const totalBytes = plan.reduce((sum, file) => sum + file.size, 0)
  let copied = 0
  let bytes = 0
  const failed: string[] = []
  const report = (done: boolean): void =>
    emitProgress({
      id: progress.id,
      label: progress.label,
      stage: done ? 'done' : 'Copying files',
      current: copied,
      total: plan.length,
      bytes,
      totalBytes,
      done
    })

  for (const file of plan) {
    try {
      ensureDir(path.dirname(file.to))
      await fs.promises.copyFile(file.from, file.to)
      copied += 1
      bytes += file.size
    } catch (error) {
      failed.push(`${path.basename(file.from)}: ${(error as Error).message}`)
    }
    if (copied % 25 === 0) report(false)
  }
  report(true)
  return { copied, bytes, failed }
}

export async function runImport(launcherId: string): Promise<ImportResult> {
  const launcher = detectLaunchers().find((candidate) => candidate.id === launcherId)
  if (!launcher) throw new Error('That launcher is no longer detected on this PC. Rescan and try again.')

  const releases = await releaseVersions()
  const knownVersions = new Set(releases)
  const fallbackVersion = releases[0] ?? '1.21.4'
  const taken = new Set(instances().map((instance) => instance.name.toLowerCase()))
  const progressId = `import:${Date.now()}`
  const imported: ImportedInstanceSummary[] = []
  const warnings: string[] = []
  const skipped: ImportResult['skipped'] = []
  let totalBytes = 0

  for (const [index, source] of launcher.instances.entries()) {
    const name = uniqueName(source.name, taken)
    const namedVersion = source.mcVersion ? undefined : versionFromName(source.name, knownVersions)
    const mcVersion = source.mcVersion ?? namedVersion ?? fallbackVersion
    let created: Instance
    try {
      created = await createInstance({
        name,
        mcVersion,
        loader: source.loader,
        loaderVersion: source.loaderVersion,
        description: `Imported from ${launcher.name}`,
        minRam: 1024,
        maxRam: 4096
      })
    } catch (error) {
      skipped.push({ instance: source.name, reason: (error as Error).message })
      continue
    }
    taken.add(name.toLowerCase())

    const label = `${index + 1}/${launcher.instances.length} · ${source.name}`
    const result = await copyInstanceData(source, created, { id: progressId, label })
    if (result.failed.length) {
      warnings.push(`${source.name}: ${result.failed.length} file(s) could not be copied (${result.failed[0]})`)
    }
    if (!source.mcVersion) {
      warnings.push(
        namedVersion
          ? `${source.name}: no version metadata found, read Minecraft ${namedVersion} from the instance name.`
          : `${source.name}: no version metadata found, imported as Minecraft ${mcVersion}. Set the version on the instance if that is wrong.`
      )
    }
    totalBytes += result.bytes
    imported.push({
      id: created.id,
      name,
      mcVersion,
      loader: source.loader,
      mods: source.counts.mods,
      resourcepacks: source.counts.resourcepacks,
      shaderpacks: source.counts.shaderpacks,
      sizeBytes: result.bytes,
      guessedVersion: !source.mcVersion && Boolean(namedVersion)
    })
  }

  emitProgress({
    id: progressId,
    label: `${launcher.name} import complete`,
    stage: 'done',
    current: 1,
    total: 1,
    done: true
  })

  return {
    launcherId,
    launcherName: launcher.name,
    instances: imported,
    warnings,
    skipped,
    sizeBytes: totalBytes
  }
}
