import fs from 'node:fs'
import path from 'node:path'
import AdmZip from 'adm-zip'
import { replaceDirFromZip } from './archive'
import { fetchJson, downloadFile, sha1File } from './http'
import {
  addBackup,
  addModProfile,
  getInstance,
  getSettings,
  listBackups,
  listModProfiles,
  removeModProfile
} from './store'
import { dirs, ensureDir, safeName, timestampName } from './paths'
import { modsDir, resourcePacksDir, shaderPacksDir, targetFolder } from './layout'
import { isVersionAgnosticProjectType, orderVersions, pickVersion } from './version-pick'
import type {
  BackupInfo,
  CompatibilityReport,
  DependencyNode,
  InstallRequest,
  InstallResult,
  InstalledMod,
  Instance,
  ModDependency,
  ModProfile,
  ProjectDetail,
  SearchHit,
  SearchParams
} from '@shared/types'
import crypto from 'node:crypto'

const MODRINTH = 'https://api.modrinth.com/v2'
const CURSEFORGE = 'https://api.curseforge.com/v1'

const loaderFacet: Record<string, string> = {
  fabric: 'fabric',
  quilt: 'quilt',
  forge: 'forge',
  neoforge: 'neoforge',
  vanilla: 'minecraft'
}

const curseLoaderId: Record<string, number> = { forge: 1, fabric: 4, quilt: 5, neoforge: 6 }

const curseClassId: Record<string, number> = {
  mod: 6,
  modpack: 4471,
  resourcepack: 12,
  shader: 6552,
  datapack: 6
}

/* ------------------------------- Modrinth ------------------------------- */

interface ModrinthHit {
  project_id: string
  project_type: string
  slug: string
  author: string
  title: string
  description: string
  categories: string[]
  display_categories?: string[]
  versions: string[]
  downloads: number
  follows: number
  icon_url?: string
  date_modified: string
  license?: string
}

interface ModrinthVersion {
  id: string
  project_id: string
  name: string
  version_number: string
  game_versions: string[]
  loaders: string[]
  downloads: number
  date_published: string
  changelog?: string
  files: {
    url: string
    filename: string
    size: number
    primary: boolean
    hashes: Record<string, string>
  }[]
  dependencies: {
    project_id?: string
    version_id?: string
    file_name?: string
    dependency_type: 'required' | 'optional' | 'incompatible' | 'embedded'
  }[]
}

function isCurseAuthError(error: unknown): boolean {
  return /HTTP (401|403)\b/.test((error as Error)?.message ?? '')
}

/** Wraps CurseForge calls so an absent or rejected key reads as instructions, not a raw 403. */
async function curseRequest<T>(url: string, key: string): Promise<T> {
  try {
    return await fetchJson<T>(url, { headers: { 'x-api-key': key } })
  } catch (error) {
    if (isCurseAuthError(error)) {
      throw new Error(
        'CurseForge rejected the API key (403). Create a free key at console.curseforge.com and paste it in Settings → Integrations, or turn CurseForge off to use Modrinth.'
      )
    }
    throw error
  }
}

export async function searchProjects(
  params: SearchParams
): Promise<{ hits: SearchHit[]; total: number; warning?: string }> {
  const settings = getSettings()
  const key = settings.curseforgeKey?.trim() ?? ''
  const wantsCurseForge = settings.curseforgeEnabled && params.projectType === 'mod'

  if (wantsCurseForge && key) {
    try {
      return await searchCurseForge(params)
    } catch (error) {
      if (!isCurseAuthError(error)) throw error
      return {
        ...(await searchModrinth(params)),
        warning: 'CurseForge rejected your API key, so these results are from Modrinth. Paste a valid key in Settings → Integrations.'
      }
    }
  }
  if (wantsCurseForge) {
    return {
      ...(await searchModrinth(params)),
      warning: 'CurseForge is enabled but has no API key yet, so these results are from Modrinth. Add a key in Settings → Integrations.'
    }
  }
  return searchModrinth(params)
}

async function searchModrinth(params: SearchParams): Promise<{ hits: SearchHit[]; total: number }> {
  const facets: string[][] = []
  if (params.projectType) facets.push([`project_type:${params.projectType}`])
  // Shaders/resource packs are not tied to a specific Minecraft version or
  // the instance loader; filtering search by either hides most of them.
  if (!isVersionAgnosticProjectType(params.projectType)) {
    if (params.gameVersion) facets.push([`versions:${params.gameVersion}`])
    if (params.loader && params.loader !== 'vanilla') facets.push([`categories:${loaderFacet[params.loader] ?? params.loader}`])
  }
  if (params.category) facets.push([`categories:${params.category}`])
  if (params.environment) facets.push([`client_side:${params.environment}`])

  const query = new URLSearchParams({
    query: params.query ?? '',
    limit: String(Math.min(params.limit ?? 20, 50)),
    offset: String(params.offset ?? 0),
    index: params.sort === 'newest' ? 'newest' : params.sort === 'updated' ? 'updated' : params.sort === 'follows' ? 'follows' : params.sort === 'downloads' ? 'downloads' : 'relevance'
  })
  // URLSearchParams performs the percent-encoding; passing a pre-encoded string here double-encodes it.
  if (facets.length) query.set('facets', JSON.stringify(facets))
  const data = await fetchJson<{ hits: ModrinthHit[]; total_hits: number }>(`${MODRINTH}/search?${query.toString()}`)
  return {
    total: data.total_hits,
    hits: data.hits.map((hit) => ({
      id: hit.project_id,
      slug: hit.slug,
      title: hit.title,
      description: hit.description,
      author: hit.author,
      iconUrl: hit.icon_url,
      downloads: hit.downloads,
      follows: hit.follows,
      categories: hit.display_categories ?? hit.categories,
      versions: hit.versions,
      loaders: hit.categories.filter((c) => c in loaderFacet),
      projectType: hit.project_type,
      updated: hit.date_modified
    }))
  }
}

function curseKey(): string {
  const key = getSettings().curseforgeKey?.trim() ?? ''
  if (!key) {
    throw new Error('CurseForge browsing needs an API key. Add one in Settings → Integrations, or turn CurseForge off to use Modrinth.')
  }
  return key
}

async function searchCurseForge(params: SearchParams): Promise<{ hits: SearchHit[]; total: number }> {
  const key = curseKey()
  const query = new URLSearchParams({
    gameId: '432',
    searchFilter: params.query ?? '',
    classId: String(curseClassId[params.projectType ?? 'mod'] ?? 6),
    sortField: params.sort === 'downloads' ? '6' : params.sort === 'newest' ? '11' : '2',
    sortOrder: 'desc',
    index: String(params.offset ?? 0),
    pageSize: String(Math.min(params.limit ?? 20, 50))
  })
  if (params.gameVersion) query.set('gameVersion', params.gameVersion)
  if (params.loader && curseLoaderId[params.loader]) query.set('modLoaderType', String(curseLoaderId[params.loader]))
  const data = await curseRequest<{
    data: {
      id: number
      name: string
      slug: string
      summary: string
      downloadCount: number
      logo?: { thumbnailUrl?: string }
      links?: { websiteUrl?: string }
      categories?: { name: string }[]
      authors?: { name: string }[]
      latestFilesIndexes?: { gameVersion: string; modLoader: number }[]
    }[]
    pagination: { totalCount: number }
  }>(`${CURSEFORGE}/mods/search?${query.toString()}`, key)
  return {
    total: data.pagination.totalCount,
    hits: data.data.map((mod) => ({
      id: `cf:${mod.id}`,
      slug: mod.slug,
      title: mod.name,
      description: mod.summary,
      author: mod.authors?.[0]?.name,
      iconUrl: mod.logo?.thumbnailUrl,
      downloads: mod.downloadCount,
      follows: 0,
      categories: (mod.categories ?? []).map((c) => c.name),
      versions: Array.from(new Set((mod.latestFilesIndexes ?? []).map((f) => f.gameVersion))),
      loaders: [],
      projectType: params.projectType ?? 'mod'
    }))
  }
}

function isCurseId(id: string): boolean {
  return id.startsWith('cf:')
}

export async function getProject(id: string, projectType?: string): Promise<ProjectDetail> {
  if (isCurseId(id)) return getCurseProject(id.slice(3))
  const project = await fetchJson<{
    id: string
    slug: string
    title: string
    description: string
    body?: string
    categories: string[]
    downloads: number
    followers: number
    icon_url?: string
    gallery?: { url: string }[]
    source_url?: string
    issues_url?: string
    project_type: string
    license?: { name?: string }
    team?: string
  }>(`${MODRINTH}/project/${id}`)
  const hits = await searchProjects({ query: project.title, limit: 1 })
  return {
    id: project.id,
    slug: project.slug,
    title: project.title,
    description: project.description,
    author: hits.hits[0]?.author,
    iconUrl: project.icon_url,
    downloads: project.downloads,
    follows: project.followers,
    categories: project.categories,
    versions: [],
    loaders: [],
    projectType: project.project_type ?? projectType ?? 'mod',
    body: project.body,
    gallery: (project.gallery ?? []).map((g) => g.url),
    sourceUrl: project.source_url,
    issuesUrl: project.issues_url,
    license: project.license?.name
  }
}

async function getCurseProject(id: string): Promise<ProjectDetail> {
  const key = await curseKey()
  const data = await curseRequest<{
    data: {
      id: number
      name: string
      slug: string
      summary: string
      downloadCount: number
      logo?: { thumbnailUrl?: string }
      screenshots?: { thumbnailUrl?: string }[]
      categories?: { name: string }[]
    }
  }>(`${CURSEFORGE}/mods/${id}`, key)
  const mod = data.data
  return {
    id: `cf:${mod.id}`,
    slug: mod.slug,
    title: mod.name,
    description: mod.summary,
    iconUrl: mod.logo?.thumbnailUrl,
    downloads: mod.downloadCount,
    follows: 0,
    categories: (mod.categories ?? []).map((c) => c.name),
    versions: [],
    loaders: [],
    projectType: 'mod',
    gallery: (mod.screenshots ?? []).map((s) => s.thumbnailUrl).filter((url): url is string => Boolean(url))
  }
}

export async function listModVersions(
  projectId: string,
  gameVersion?: string,
  loader?: string,
  projectType?: string
): Promise<import('@shared/types').ModVersion[]> {
  // Shaders/resource packs: list every build (exact-version builds first)
  // instead of asking the API for the instance version/loader, which
  // shader builds never carry and so returned an empty list.
  const agnostic = isVersionAgnosticProjectType(projectType)
  if (isCurseId(projectId)) {
    const key = curseKey()
    const data = await curseRequest<{
      data: {
        id: number
        displayName: string
        fileName: string
        fileDate: string
        fileLength: number
        downloadCount: number
        gameVersions: string[]
        downloadUrl: string | null
        dependencies?: { modId: number; relationType: number }[]
      }[]
    }>(`${CURSEFORGE}/mods/${projectId.slice(3)}/files?pageSize=50`, key)
    return orderVersions(data.data, gameVersion, projectType)
      .filter((file) => agnostic || !gameVersion || file.gameVersions.includes(gameVersion))
      .map((file) => ({
        id: String(file.id),
        name: file.displayName,
        versionNumber: file.displayName,
        gameVersions: file.gameVersions,
        loaders: loader ? [loader] : [],
        downloads: file.downloadCount,
        datePublished: file.fileDate,
        files: [
          {
            url: file.downloadUrl ?? `https://mediafilez.forgecdn.net/files/${Math.floor(file.id / 1000)}/${file.id % 1000}/${file.fileName}`,
            filename: file.fileName,
            size: file.fileLength,
            primary: true
          }
        ],
        dependencies: (file.dependencies ?? []).map((dep) => ({
          projectId: `cf:${dep.modId}`,
          dependencyType: dep.relationType === 3 ? 'required' : dep.relationType === 2 ? 'optional' : 'embedded'
        }))
      }))
  }
  const query = new URLSearchParams()
  if (!agnostic && gameVersion) query.set('game_versions', JSON.stringify([gameVersion]))
  if (!agnostic && loader && loader !== 'vanilla') query.set('loaders', JSON.stringify([loader]))
  const fetched = await fetchJson<ModrinthVersion[]>(
    `${MODRINTH}/project/${projectId}/version${query.toString() ? `?${query.toString()}` : ''}`
  )
  const versions = orderVersions(fetched, gameVersion, projectType)
  return versions.map((v) => ({
    id: v.id,
    name: v.name,
    versionNumber: v.version_number,
    gameVersions: v.game_versions,
    loaders: v.loaders,
    downloads: v.downloads,
    datePublished: v.date_published,
    changelog: v.changelog,
    files: v.files.map((f) => ({ url: f.url, filename: f.filename, size: f.size, primary: f.primary, hashes: f.hashes })),
    dependencies: v.dependencies.map((d) => ({
      projectId: d.project_id,
      versionId: d.version_id,
      fileName: d.file_name,
      dependencyType: d.dependency_type
    }))
  }))
}

async function downloadVersionFile(
  version: ModrinthVersion,
  folder: string,
  label: string
): Promise<{ fileName: string; name: string }> {
  const file = version.files.find((f) => f.primary) ?? version.files[0]
  if (!file) throw new Error(`No downloadable file for ${label}.`)
  ensureDir(folder)
  const dest = path.join(folder, file.filename)
  await downloadFile({ url: file.url, dest, sha1: file.hashes?.sha1, size: file.size, label: file.filename })
  return { fileName: file.filename, name: label }
}

export async function installProject(request: InstallRequest): Promise<InstallResult> {
  const instance = getInstance(request.instanceId)
  if (!instance) throw new Error('Instance not found.')
  const projectType = request.projectType ?? 'mod'
  const folder = targetFolder(instance, projectType)
  const installed: { name: string; fileName: string }[] = []
  const warnings: string[] = []

  if (isCurseId(request.projectId)) {
    const versions = await listModVersions(request.projectId, instance.mcVersion, instance.loader, projectType)
    const version = request.versionId
      ? versions.find((v) => v.id === request.versionId)
      : pickVersion(versions, instance, projectType)
    if (!version)
      throw new Error(
        isVersionAgnosticProjectType(projectType)
          ? 'This project has no downloadable files on CurseForge.'
          : 'No CurseForge file matches this instance version and loader.'
      )
    const file = version.files[0]
    ensureDir(folder)
    await downloadFile({ url: file.url, dest: path.join(folder, file.filename), size: file.size, label: file.filename })
    installed.push({ name: version.name, fileName: file.filename })
    return { installed, warnings }
  }

  let version: ModrinthVersion | undefined
  if (request.versionId) {
    version = await fetchJson<ModrinthVersion>(`${MODRINTH}/version/${request.versionId}`)
  } else {
    const versions = await fetchJson<ModrinthVersion[]>(`${MODRINTH}/project/${request.projectId}/version`)
    version = pickVersion(versions, instance, projectType)
  }
  if (!version)
    throw new Error(
      isVersionAgnosticProjectType(projectType)
        ? 'This project has no downloadable files.'
        : 'No compatible version was found for this instance.'
    )

  const primary = await downloadVersionFile(version, folder, version.name)
  installed.push({ ...primary, name: version.name })

  // Walk the whole required-dependency tree, breadth first: a dependency can have
  // dependencies of its own, and the mod is unusable until all of them are present.
  const seen = new Set<string>([request.projectId])
  const queue = version.dependencies.filter((d) => d.dependency_type === 'required' && d.project_id)
  let visited = 0
  while (queue.length && visited < 40) {
    visited += 1
    const dependency = queue.shift()!
    if (!dependency.project_id || seen.has(dependency.project_id)) continue
    seen.add(dependency.project_id)
    try {
      const depVersions = await fetchJson<ModrinthVersion[]>(
        `${MODRINTH}/project/${dependency.project_id}/version`
      )
      // Dependencies are mods even when the parent is a shader/resource
      // pack, so they keep strict version+loader matching.
      const depVersion = dependency.version_id
        ? (depVersions.find((v) => v.id === dependency.version_id) ?? pickVersion(depVersions, instance, 'mod'))
        : pickVersion(depVersions, instance, 'mod')
      if (!depVersion) {
        warnings.push(`Dependency ${dependency.project_id} has no build for ${instance.mcVersion}.`)
        continue
      }
      const downloaded = await downloadVersionFile(depVersion, folder, depVersion.name)
      installed.push({ ...downloaded, name: depVersion.name })
      for (const transitive of depVersion.dependencies) {
        if (transitive.dependency_type === 'required' && transitive.project_id && !seen.has(transitive.project_id)) {
          queue.push(transitive)
        }
      }
    } catch (error) {
      warnings.push(`Could not install dependency ${dependency.project_id}: ${(error as Error).message}`)
    }
  }
  return { installed, warnings }
}

/** Modrinth projects a loader cannot run without; installed alongside the instance. */
const loaderEssentials: Partial<Record<Instance['loader'], string[]>> = {
  fabric: ['fabric-api']
}

export async function installLoaderEssentials(instance: Instance): Promise<InstallResult> {
  const installed: { name: string; fileName: string }[] = []
  const warnings: string[] = []
  for (const projectId of loaderEssentials[instance.loader] ?? []) {
    try {
      const result = await installProject({ instanceId: instance.id, source: 'modrinth', projectId, projectType: 'mod' })
      installed.push(...result.installed)
      warnings.push(...result.warnings)
    } catch (error) {
      warnings.push(`Could not install ${projectId}: ${(error as Error).message}`)
    }
  }
  return { installed, warnings }
}

/* --------------------------- Local mod metadata --------------------------- */

interface ParsedMetadata {
  modId: string
  name: string
  version: string
  description: string
  authors: string[]
  loader: string
  dependencies: ModDependency[]
  icon?: string
}

function parseTomlSection(text: string, sectionHeader: string): Record<string, string>[] {
  const lines = text.split(/\r?\n/)
  const blocks: Record<string, string>[] = []
  let current: Record<string, string> | null = null
  let inSection = false
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index].trim()
    if (line.startsWith('[[')) {
      // Forge and NeoForge write one block per dependency as
      // [[dependencies.<modid>]], so any header in the section starts a block.
      inSection = line === `[[${sectionHeader}]]` || line.startsWith(`[[${sectionHeader}.`)
      if (inSection) {
        current = {}
        blocks.push(current)
      }
      continue
    }
    if (line.startsWith('[')) {
      // A single-bracket table belongs to another section.
      inSection = false
      continue
    }
    if (!inSection || !current) continue
    const match = line.match(/^([A-Za-z0-9_.-]+)\s*=\s*(.+)$/)
    if (!match) continue
    const key = match[1]
    let value = match[2].trim()
    const triple = value.match(/^(["']{3})(.*)$/)
    if (triple) {
      // Multi-line strings, used by the Forge template for descriptions.
      const fence = triple[1]
      let rest = triple[2]
      while (!rest.includes(fence) && index + 1 < lines.length) {
        index += 1
        rest += `\n${lines[index]}`
      }
      const end = rest.indexOf(fence)
      current[key] = (end === -1 ? rest : rest.slice(0, end)).trim()
      continue
    }
    const quoted = value.match(/^(["'])(.*)\1$/)
    if (quoted) value = quoted[2]
    else value = value.replace(/\s+#.*$/, '').trim()
    current[key] = value
  }
  return blocks
}

export function readModMetadata(jarPath: string): ParsedMetadata | null {
  try {
    const zip = new AdmZip(jarPath)
    const readText = (name: string): string | null => {
      const entry = zip.getEntry(name)
      return entry ? entry.getData().toString('utf8') : null
    }
    const iconEntryName = zip
      .getEntries()
      .map((e) => e.entryName)
      .find((name) => /(^|\/)(icon|logo)\.png$/i.test(name))
    let icon: string | undefined
    if (iconEntryName) {
      const entry = zip.getEntry(iconEntryName)
      if (entry) icon = `data:image/png;base64,${entry.getData().toString('base64')}`
    }

    const fabricJson = readText('fabric.mod.json')
    if (fabricJson) {
      const data = JSON.parse(fabricJson) as {
        id: string
        name?: string
        version?: string
        description?: string
        authors?: (string | { name: string })[]
        depends?: Record<string, string | string[]>
        breaks?: Record<string, string>
        conflicts?: Record<string, string>
      }
      return {
        modId: data.id,
        name: data.name ?? data.id,
        version: String(data.version ?? 'unknown'),
        description: data.description ?? '',
        authors: (data.authors ?? []).map((a) => (typeof a === 'string' ? a : a.name)),
        loader: 'fabric',
        icon,
        dependencies: [
          ...Object.keys(data.depends ?? {}).map((id) => ({ id, version: String(data.depends?.[id] ?? ''), kind: 'required' as const })),
          ...Object.keys(data.breaks ?? {}).map((id) => ({ id, kind: 'breaks' as const })),
          ...Object.keys(data.conflicts ?? {}).map((id) => ({ id, kind: 'incompatible' as const }))
        ]
      }
    }

    const quiltJson = readText('quilt.mod.json')
    if (quiltJson) {
      const data = JSON.parse(quiltJson) as {
        quilt_loader?: {
          id: string
          version?: string
          metadata?: { name?: string; description?: string; contributors?: Record<string, string> }
          depends?: { id: string; versions?: string }[]
        }
      }
      const loader = data.quilt_loader
      if (loader) {
        return {
          modId: loader.id,
          name: loader.metadata?.name ?? loader.id,
          version: String(loader.version ?? 'unknown'),
          description: loader.metadata?.description ?? '',
          authors: Object.keys(loader.metadata?.contributors ?? {}),
          loader: 'quilt',
          icon,
          dependencies: (loader.depends ?? []).map((d) => ({ id: d.id, version: d.versions, kind: 'required' as const }))
        }
      }
    }

    const modsToml = readText('META-INF/neoforge.mods.toml') ?? readText('META-INF/mods.toml')
    if (modsToml) {
      const mods = parseTomlSection(modsToml, 'mods')
      const deps = parseTomlSection(modsToml, 'dependencies')
      const first = mods[0]
      if (first) {
        return {
          modId: first.modId ?? 'unknown',
          name: first.displayName ?? first.modId ?? 'Unknown mod',
          version: first.version ?? 'unknown',
          description: first.description ?? '',
          authors: [first.authors ?? ''].filter(Boolean),
          loader: readText('META-INF/neoforge.mods.toml') ? 'neoforge' : 'forge',
          icon,
          dependencies: deps.map((d) => ({
            id: d.modId ?? 'unknown',
            version: d.versionRange,
            // Forge marks a dependency with mandatory=true; NeoForge uses type=...
            kind:
              d.type === 'incompatible'
                ? ('incompatible' as const)
                : d.mandatory === 'true' || d.type === 'required'
                  ? ('required' as const)
                  : ('optional' as const)
          }))
        }
      }
    }

    const mcmod = readText('mcmod.info')
    if (mcmod) {
      const parsed = JSON.parse(mcmod) as
        | { modid: string; name?: string; version?: string; description?: string; authorList?: string[] }[]
        | { modList: { modid: string; name?: string; version?: string; description?: string; authorList?: string[] }[] }
      const list = Array.isArray(parsed) ? parsed : parsed.modList
      const first = list?.[0]
      if (first) {
        return {
          modId: first.modid,
          name: first.name ?? first.modid,
          version: first.version ?? 'unknown',
          description: first.description ?? '',
          authors: first.authorList ?? [],
          loader: 'forge',
          icon,
          dependencies: []
        }
      }
    }
  } catch {
    return null
  }
  return null
}

function jarFiles(dir: string): { fileName: string; enabled: boolean }[] {
  try {
    return fs
      .readdirSync(dir)
      .filter((f) => f.endsWith('.jar') || f.endsWith('.jar.disabled'))
      .map((f) => ({ fileName: f, enabled: f.endsWith('.jar') }))
  } catch {
    return []
  }
}

export async function listInstalledMods(instanceId: string): Promise<InstalledMod[]> {
  const instance = getInstance(instanceId)
  if (!instance) throw new Error('Instance not found.')
  const dir = modsDir(instance)
  const mods: InstalledMod[] = []
  for (const { fileName, enabled } of jarFiles(dir)) {
    const full = path.join(dir, fileName)
    const metadata = readModMetadata(full)
    const stat = fs.statSync(full)
    mods.push({
      fileName,
      modId: metadata?.modId ?? fileName.replace(/\.jar(\.disabled)?$/, ''),
      name: metadata?.name ?? fileName,
      version: metadata?.version ?? 'unknown',
      description: metadata?.description,
      authors: metadata?.authors ?? [],
      loader: metadata?.loader ?? instance.loader,
      enabled,
      dependencies: metadata?.dependencies ?? [],
      sizeBytes: stat.size,
      icon: metadata?.icon,
      source: 'local'
    })
  }
  return mods.sort((a, b) => a.name.localeCompare(b.name))
}

export function setModEnabled(instanceId: string, fileName: string, enabled: boolean): string {
  const instance = getInstance(instanceId)
  if (!instance) throw new Error('Instance not found.')
  const dir = modsDir(instance)
  const source = path.join(dir, fileName)
  if (!fs.existsSync(source)) throw new Error('Mod file not found.')
  const target = enabled
    ? source.endsWith('.disabled')
      ? source.replace(/\.disabled$/, '')
      : source
    : source.endsWith('.disabled')
      ? source
      : `${source}.disabled`
  if (source !== target) fs.renameSync(source, target)
  return path.basename(target)
}

export function deleteMod(instanceId: string, fileName: string): void {
  const instance = getInstance(instanceId)
  if (!instance) throw new Error('Instance not found.')
  fs.rmSync(path.join(modsDir(instance), fileName), { force: true })
}

export async function checkModUpdates(instanceId: string): Promise<InstalledMod[]> {
  const instance = getInstance(instanceId)
  if (!instance) throw new Error('Instance not found.')
  const mods = await listInstalledMods(instanceId)
  const jarMods = mods.filter((m) => m.fileName.endsWith('.jar'))
  const hashes = jarMods.map((m) => sha1File(path.join(modsDir(instance), m.fileName)))
  if (!hashes.length) return mods
  const mapping = await fetchJson<Record<string, { project_id: string; version_number: string }>>(
    `${MODRINTH}/version_files`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ hashes, algorithm: 'sha1' })
    }
  ).catch(() => ({}) as Record<string, { project_id: string; version_number: string }>)
  const byFile = new Map(jarMods.map((m, index) => [m.fileName, { mod: m, hash: hashes[index] }]))
  await Promise.all(
    Array.from(byFile.entries()).map(async ([fileName, { mod, hash }]) => {
      const known = mapping[hash]
      if (!known) return
      mod.projectId = known.project_id
      mod.source = 'modrinth'
      try {
        const versions = await fetchJson<ModrinthVersion[]>(
          `${MODRINTH}/project/${known.project_id}/version?game_versions=${encodeURIComponent(
            JSON.stringify([instance.mcVersion])
          )}&loaders=${encodeURIComponent(JSON.stringify([instance.loader === 'vanilla' ? 'fabric' : instance.loader]))}`
        )
        const latest = versions.sort((a, b) => Date.parse(b.date_published) - Date.parse(a.date_published))[0]
        if (latest && latest.version_number !== known.version_number) {
          mod.updateAvailable = latest.version_number
        }
      } catch {
        /* ignore per-mod lookup failures */
      }
      void fileName
    })
  )
  return mods
}

export async function updateMod(instanceId: string, fileName: string): Promise<void> {
  const instance = getInstance(instanceId)
  if (!instance) throw new Error('Instance not found.')
  const full = path.join(modsDir(instance), fileName)
  const hash = sha1File(full)
  const mapping = await fetchJson<Record<string, { project_id: string }>>(`${MODRINTH}/version_files`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ hashes: [hash], algorithm: 'sha1' })
  })
  const known = mapping[hash]
  if (!known) throw new Error('This mod is not published on Modrinth, so it cannot be updated automatically.')
  const versions = await fetchJson<ModrinthVersion[]>(`${MODRINTH}/project/${known.project_id}/version`)
  const target = pickVersion(versions, instance, 'mod')
  if (!target) throw new Error('No newer compatible version is available.')
  await downloadVersionFile(target, modsDir(instance), target.name)
  if (!target.files.some((f) => f.filename === fileName)) {
    try {
      fs.rmSync(full, { force: true })
    } catch {
      /* keep old file if it is locked */
    }
  }
}

export async function dependencyGraph(instanceId: string): Promise<DependencyNode[]> {
  const mods = await listInstalledMods(instanceId)
  const byId = new Map(mods.map((m) => [m.modId.toLowerCase(), m]))
  const builtins = new Set(['minecraft', 'java', 'fabricloader', 'fabric-api', 'forge', 'neoforge', 'quilt_loader', 'quilted_fabric_api'])
  return mods.map((mod) => ({
    id: mod.modId,
    name: mod.name,
    version: mod.version,
    enabled: mod.enabled,
    children: mod.dependencies
      .filter((d) => d.kind !== 'breaks' && d.kind !== 'incompatible')
      .map((d) => d.id)
      .filter((id) => !builtins.has(id.toLowerCase()))
      .map((id) => {
        const found = byId.get(id.toLowerCase())
        return found ? found.modId : id
      }),
    missing: mod.dependencies.some((d) => d.kind === 'required' && !builtins.has(d.id.toLowerCase()) && !byId.has(d.id.toLowerCase()))
  }))
}

export async function compatibilityReport(instanceId: string): Promise<CompatibilityReport> {
  const instance = getInstance(instanceId)
  if (!instance) throw new Error('Instance not found.')
  const mods = await listInstalledMods(instanceId)
  const byId = new Map<string, InstalledMod[]>()
  for (const mod of mods) {
    const key = mod.modId.toLowerCase()
    byId.set(key, [...(byId.get(key) ?? []), mod])
  }
  const builtins = new Set(['minecraft', 'java', 'fabricloader', 'fabric-api', 'forge', 'neoforge', 'quilt_loader', 'cloth-config', 'cloth_config'])
  const missing: CompatibilityReport['missing'] = []
  const disabledDependencies: CompatibilityReport['disabledDependencies'] = []
  const conflicts: CompatibilityReport['conflicts'] = []
  for (const mod of mods) {
    for (const dependency of mod.dependencies) {
      const key = dependency.id.toLowerCase()
      if (builtins.has(key)) continue
      if (dependency.kind === 'incompatible' || dependency.kind === 'breaks') {
        if (byId.has(key)) conflicts.push({ a: mod.name, b: byId.get(key)![0].name, reason: `${mod.name} declares ${dependency.id} as incompatible` })
        continue
      }
      if (dependency.kind !== 'required') continue
      const found = byId.get(key)
      if (!found) missing.push({ modId: dependency.id, requiredBy: mod.name })
      else if (!found.some((f) => f.enabled)) disabledDependencies.push({ modId: dependency.id, requiredBy: mod.name })
    }
  }
  const duplicateIds = Array.from(byId.entries())
    .filter(([, files]) => files.length > 1)
    .map(([modId, files]) => ({ modId, files: files.map((f) => f.fileName) }))
  const loaderMismatch = mods
    .filter((mod) => {
      if (mod.loader === 'fabric' && mod.loader === instance.loader) return false
      if (instance.loader === 'quilt' && mod.loader === 'fabric') return false
      if (instance.loader === 'neoforge' && mod.loader === 'forge') return false
      return mod.loader !== instance.loader && !(instance.loader === 'vanilla')
    })
    .map((mod) => `${mod.name} is built for ${mod.loader}`)
  return {
    missing,
    duplicateIds,
    loaderMismatch,
    disabledDependencies,
    conflicts,
    healthy: !missing.length && !duplicateIds.length && !loaderMismatch.length && !conflicts.length
  }
}

/* ------------------------- Mod profiles & backups ------------------------- */

export function getModProfiles(instanceId: string): ModProfile[] {
  return listModProfiles(instanceId)
}

export function saveModProfile(instanceId: string, name: string): ModProfile {
  const instance = getInstance(instanceId)
  if (!instance) throw new Error('Instance not found.')
  const files = jarFiles(modsDir(instance))
  const profile: ModProfile = {
    id: crypto.randomUUID(),
    instanceId,
    name: name.trim() || 'Profile',
    enabledFiles: files.filter((f) => f.enabled).map((f) => f.fileName.replace(/\.jar$/, '')),
    disabledFiles: files.filter((f) => !f.enabled).map((f) => f.fileName.replace(/\.jar\.disabled$/, '')),
    createdAt: Date.now()
  }
  return addModProfile(profile)
}

export function applyModProfile(profileId: string): number {
  const profile = listModProfiles().find((p) => p.id === profileId)
  if (!profile) throw new Error('Mod profile not found.')
  const instance = getInstance(profile.instanceId)
  if (!instance) throw new Error('Instance not found.')
  const dir = modsDir(instance)
  const enabled = new Set(profile.enabledFiles)
  const disabled = new Set(profile.disabledFiles)
  let changed = 0
  for (const file of jarFiles(dir)) {
    const base = file.fileName.replace(/\.jar(\.disabled)?$/, '')
    if (enabled.has(base) && !file.enabled) {
      setModEnabled(instance.id, file.fileName, true)
      changed += 1
    } else if (disabled.has(base) && file.enabled) {
      setModEnabled(instance.id, file.fileName, false)
      changed += 1
    }
  }
  return changed
}

export function deleteModProfile(id: string): void {
  removeModProfile(id)
}

export function backupMods(instanceId: string): BackupInfo {
  const instance = getInstance(instanceId)
  if (!instance) throw new Error('Instance not found.')
  const dir = modsDir(instance)
  if (!fs.existsSync(dir)) throw new Error('This instance has no mods folder.')
  ensureDir(dirs.backups())
  const file = path.join(dirs.backups(), `${safeName(instance.name)}-mods-${timestampName('', '.zip').replace(/^-/, '')}`)
  const zip = new AdmZip()
  zip.addLocalFolder(dir)
  zip.writeZip(file)
  const entry: BackupInfo = {
    id: crypto.randomUUID(),
    file,
    instanceId,
    kind: 'mods',
    createdAt: Date.now(),
    sizeBytes: fs.statSync(file).size,
    label: 'mods snapshot'
  }
  addBackup(entry)
  return entry
}

export function restoreMods(instanceId: string, backupId: string): void {
  const instance = getInstance(instanceId)
  if (!instance) throw new Error('Instance not found.')
  const backup = listBackups().find((b) => b.id === backupId && b.kind === 'mods')
  if (!backup) throw new Error('Mod backup not found.')
  if (!fs.existsSync(backup.file)) throw new Error('The mod backup archive is missing from disk.')
  const dir = modsDir(instance)
  // Validates and stages the archive first; the existing mods folder is
  // only replaced once the backup has extracted cleanly.
  replaceDirFromZip(backup.file, dir)
}

export function listModBackups(instanceId: string): BackupInfo[] {
  return listBackups().filter((b) => b.instanceId === instanceId && b.kind === 'mods')
}

export { modsDir, shaderPacksDir, resourcePacksDir }
