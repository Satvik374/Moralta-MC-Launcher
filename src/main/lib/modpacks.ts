import fs from 'node:fs'
import path from 'node:path'
import AdmZip from 'adm-zip'
import { fetchJson, downloadFile, sha1File } from './http'
import { dirs, ensureDir, safeName, timestampName } from './paths'
import { addInstalledModpack, getInstance, getSettings, listInstalledModpacks } from './store'
import { createInstance } from './instances'
import { ensureInstanceReady } from './installer'
import { resolveJava } from './java'
import { getProject, searchProjects } from './mods'
import type {
  InstalledModpack,
  Instance,
  LoaderKind,
  ModpackManifestEntry,
  ProjectDetail,
  SearchParams
} from '@shared/types'

const MODRINTH = 'https://api.modrinth.com/v2'
const CURSEFORGE = 'https://api.curseforge.com/v1'

interface MrpackIndex {
  formatVersion: number
  game: string
  versionId: string
  name: string
  summary?: string
  files: { path: string; hashes: { sha1?: string; sha512?: string }; env?: { client?: string; server?: string }; downloads: string[]; fileSize: number }[]
  dependencies: Record<string, string>
}

function loaderFromDependencies(dependencies: Record<string, string>): { loader: LoaderKind; loaderVersion?: string } {
  if (dependencies['fabric-loader']) return { loader: 'fabric', loaderVersion: dependencies['fabric-loader'] }
  if (dependencies['quilt-loader']) return { loader: 'quilt', loaderVersion: dependencies['quilt-loader'] }
  if (dependencies.neoforge) return { loader: 'neoforge', loaderVersion: dependencies.neoforge }
  if (dependencies.forge) return { loader: 'forge', loaderVersion: dependencies.forge }
  return { loader: 'vanilla' }
}

export async function featuredModpacks(params: SearchParams): Promise<{ hits: ModpackManifestEntry[]; total: number }> {
  const result = await searchProjects({ ...params, projectType: 'modpack' })
  return {
    total: result.total,
    hits: result.hits.map((hit) => ({
      name: hit.title,
      version: hit.versions[0] ?? '',
      author: hit.author ?? 'Community',
      description: hit.description,
      mcVersion: hit.versions[0] ?? '',
      loader: hit.loaders[0] ?? 'unknown',
      mods: 0,
      downloads: hit.downloads,
      iconUrl: hit.iconUrl,
      categories: hit.categories,
      projectId: hit.id,
      source: hit.id.startsWith('cf:') ? 'curseforge' : 'modrinth'
    }))
  }
}

export function installedModpacks(): InstalledModpack[] {
  return listInstalledModpacks()
}

async function installMrpackArchive(archivePath: string, displayName?: string): Promise<Instance> {
  const zip = new AdmZip(archivePath)
  const indexEntry = zip.getEntry('modrinth.index.json')
  if (!indexEntry) throw new Error('This is not a Modrinth modpack (.mrpack): modrinth.index.json is missing.')
  const index = JSON.parse(indexEntry.getData().toString('utf8')) as MrpackIndex
  const mcVersion = index.dependencies.minecraft
  if (!mcVersion) throw new Error('The modpack does not declare a Minecraft version.')
  const { loader, loaderVersion } = loaderFromDependencies(index.dependencies)

  const instance = await createInstance({
    name: displayName ?? index.name ?? 'Imported modpack',
    mcVersion,
    loader,
    loaderVersion,
    description: index.summary ?? ''
  })

  const files = index.files.filter((file) => file.env?.client !== 'unsupported')
  let done = 0
  for (const file of files) {
    done += 1
    const dest = path.join(instance.path, file.path)
    if (!path.resolve(dest).startsWith(path.resolve(instance.path) + path.sep)) continue
    ensureDir(path.dirname(dest))
    const url = file.downloads[0]
    if (!url) continue
    try {
      await downloadFile({ url, dest, sha1: file.hashes.sha1, size: file.fileSize, label: file.path })
    } catch {
      /* one failed file should not abort the pack */
    }
  }
  // Extract overrides (config, options, resource packs, saves) over the instance folder.
  for (const prefix of ['overrides/', 'client-overrides/']) {
    for (const entry of zip.getEntries()) {
      if (!entry.entryName.startsWith(prefix) || entry.isDirectory) continue
      const relative = entry.entryName.slice(prefix.length)
      if (!relative) continue
      const dest = path.join(instance.path, relative)
      if (!path.resolve(dest).startsWith(path.resolve(instance.path) + path.sep)) continue
      ensureDir(path.dirname(dest))
      fs.writeFileSync(dest, entry.getData())
    }
  }
  const settings = getSettings()
  const java = await resolveJava(mcVersion, undefined, settings.autoDownloadJava)
  await ensureInstanceReady(instance, settings, java.path, () => undefined)
  addInstalledModpack({
    name: index.name ?? instance.name,
    version: index.versionId ?? '1.0.0',
    author: 'Modrinth',
    description: index.summary ?? '',
    mcVersion,
    loader,
    mods: files.filter((f) => f.path.startsWith('mods/')).length,
    downloads: 0,
    categories: [],
    projectId: undefined,
    source: 'modrinth',
    instanceId: instance.id,
    installedAt: Date.now()
  })
  return { ...instance, installed: true }
}

export async function installModpackFromModrinth(projectId: string, versionId?: string): Promise<Instance> {
  let version: { id: string; name: string; files: { url: string; filename: string; primary: boolean; size: number }[] } | undefined
  if (versionId) {
    version = await fetchJson(`${MODRINTH}/version/${versionId}`)
  } else {
    const versions = await fetchJson<{ id: string; name: string; date_published: string; files: { url: string; filename: string; primary: boolean; size: number }[] }[]>(
      `${MODRINTH}/project/${projectId}/version`
    )
    version = versions.sort((a, b) => Date.parse(b.date_published) - Date.parse(a.date_published))[0]
  }
  if (!version) throw new Error('No version of this modpack is published.')
  const file = version.files.find((f) => f.primary) ?? version.files[0]
  const dest = path.join(ensureDir(dirs.cache()), `${safeName(version.name)}.mrpack`)
  await downloadFile({ url: file.url, dest, size: file.size, label: file.filename })
  return installMrpackArchive(dest, version.name)
}

async function installCurseForgePack(modId: string, fileId?: string): Promise<Instance> {
  const settings = getSettings()
  if (!settings.curseforgeKey) {
    throw new Error('CurseForge modpacks need a CurseForge API key. Add it in Settings → Integrations.')
  }
  const key = settings.curseforgeKey
  const filesResponse = await fetchJson<{
    data: { id: number; fileName: string; downloadUrl: string | null; gameVersions: string[] }[]
  }>(`${CURSEFORGE}/mods/${modId}/files?pageSize=50`, { headers: { 'x-api-key': key } })
  const file = fileId
    ? filesResponse.data.find((f) => String(f.id) === fileId)
    : filesResponse.data[0]
  if (!file) throw new Error('No file of this modpack could be found.')
  const url = file.downloadUrl ?? `https://mediafilez.forgecdn.net/files/${Math.floor(file.id / 1000)}/${file.id % 1000}/${file.fileName}`
  const dest = path.join(ensureDir(dirs.cache()), file.fileName)
  await downloadFile({ url, dest, label: file.fileName })
  return installCurseForgeZip(dest)
}

async function installCurseForgeZip(archivePath: string, displayName?: string): Promise<Instance> {
  const zip = new AdmZip(archivePath)
  const manifestEntry = zip.getEntry('manifest.json')
  if (!manifestEntry) throw new Error('manifest.json is missing: this is not a CurseForge modpack.')
  const manifest = JSON.parse(manifestEntry.getData().toString('utf8')) as {
    name: string
    version: string
    author: string
    minecraft: { version: string; modLoaders: { id: string; primary: boolean }[] }
    files: { projectID: number; fileID: number; required: boolean }[]
    overrides?: string
  }
  const loaderEntry = manifest.minecraft.modLoaders.find((l) => l.primary) ?? manifest.minecraft.modLoaders[0]
  const loaderId = loaderEntry?.id ?? ''
  const loader: LoaderKind = loaderId.startsWith('fabric') ? 'fabric' : loaderId.startsWith('quilt') ? 'quilt' : loaderId.startsWith('neoforge') ? 'neoforge' : 'forge'
  const loaderVersion = loaderId.includes('-') ? loaderId.split('-').slice(1).join('-') : undefined

  const instance = await createInstance({
    name: displayName ?? manifest.name ?? 'CurseForge pack',
    mcVersion: manifest.minecraft.version,
    loader,
    loaderVersion,
    description: `${manifest.name} by ${manifest.author}`
  })

  const settings = getSettings()
  if (settings.curseforgeKey) {
    for (const file of manifest.files) {
      try {
        const data = await fetchJson<{ data: { downloadUrl: string | null; fileName: string; id: number } }>(
          `${CURSEFORGE}/mods/${file.projectID}/files/${file.fileID}`,
          { headers: { 'x-api-key': settings.curseforgeKey } }
        )
        const url =
          data.data.downloadUrl ??
          `https://mediafilez.forgecdn.net/files/${Math.floor(data.data.id / 1000)}/${data.data.id % 1000}/${data.data.fileName}`
        const dest = path.join(instance.path, 'mods', data.data.fileName)
        ensureDir(path.dirname(dest))
        await downloadFile({ url, dest, label: data.data.fileName })
      } catch {
        /* keep going; the pack may still start */
      }
    }
  }
  const overridePrefix = manifest.overrides ?? 'overrides'
  for (const entry of zip.getEntries()) {
    if (!entry.entryName.startsWith(`${overridePrefix}/`) || entry.isDirectory) continue
    const relative = entry.entryName.slice(overridePrefix.length + 1)
    const dest = path.join(instance.path, relative)
    if (!path.resolve(dest).startsWith(path.resolve(instance.path) + path.sep)) continue
    ensureDir(path.dirname(dest))
    fs.writeFileSync(dest, entry.getData())
  }
  const java = await resolveJava(manifest.minecraft.version, undefined, settings.autoDownloadJava)
  await ensureInstanceReady(instance, settings, java.path, () => undefined)
  addInstalledModpack({
    name: manifest.name,
    version: manifest.version,
    author: manifest.author,
    description: `${manifest.files.length} files`,
    mcVersion: manifest.minecraft.version,
    loader,
    mods: manifest.files.length,
    downloads: 0,
    categories: [],
    source: 'curseforge',
    instanceId: instance.id,
    installedAt: Date.now()
  })
  return { ...instance, installed: true }
}

export async function importModpackFile(file: string, name?: string): Promise<Instance> {
  const lower = file.toLowerCase()
  if (lower.endsWith('.mrpack')) return installMrpackArchive(file, name)
  if (lower.endsWith('.zip')) {
    const zip = new AdmZip(file)
    if (zip.getEntry('modrinth.index.json')) return installMrpackArchive(file, name)
    if (zip.getEntry('manifest.json')) return installCurseForgeZip(file, name)
    if (zip.getEntry('moralta-pack.json')) return installMoraltaPack(file, name)
    throw new Error('Unrecognised archive. Supported: .mrpack, CurseForge .zip with manifest.json, and Moralta packs.')
  }
  throw new Error('Unsupported file type. Choose a .mrpack or .zip modpack.')
}

interface MoraltaPackManifest {
  formatVersion: number
  name: string
  version: string
  author: string
  description: string
  mcVersion: string
  loader: LoaderKind
  loaderVersion?: string
  mods: { fileName: string; sha1: string }[]
}

async function installMoraltaPack(file: string, name?: string): Promise<Instance> {
  const zip = new AdmZip(file)
  const entry = zip.getEntry('moralta-pack.json')
  if (!entry) throw new Error('moralta-pack.json is missing.')
  const manifest = JSON.parse(entry.getData().toString('utf8')) as MoraltaPackManifest
  const instance = await createInstance({
    name: name ?? manifest.name,
    mcVersion: manifest.mcVersion,
    loader: manifest.loader,
    loaderVersion: manifest.loaderVersion,
    description: manifest.description
  })
  for (const mod of manifest.mods) {
    const modEntry = zip.getEntry(`mods/${mod.fileName}`)
    if (!modEntry) continue
    const dest = path.join(instance.path, 'mods', mod.fileName)
    ensureDir(path.dirname(dest))
    fs.writeFileSync(dest, modEntry.getData())
  }
  for (const zipEntry of zip.getEntries()) {
    if (!zipEntry.entryName.startsWith('overrides/') || zipEntry.isDirectory) continue
    const relative = zipEntry.entryName.slice('overrides/'.length)
    const dest = path.join(instance.path, relative)
    if (!path.resolve(dest).startsWith(path.resolve(instance.path) + path.sep)) continue
    ensureDir(path.dirname(dest))
    fs.writeFileSync(dest, zipEntry.getData())
  }
  const settings = getSettings()
  const java = await resolveJava(manifest.mcVersion, undefined, settings.autoDownloadJava)
  await ensureInstanceReady(instance, settings, java.path, () => undefined)
  addInstalledModpack({
    name: manifest.name,
    version: manifest.version,
    author: manifest.author,
    description: manifest.description,
    mcVersion: manifest.mcVersion,
    loader: manifest.loader,
    mods: manifest.mods.length,
    downloads: 0,
    categories: [],
    source: 'local',
    instanceId: instance.id,
    installedAt: Date.now()
  })
  return { ...instance, installed: true }
}

export function exportModpack(instanceId: string, destination?: string): string {
  const instance = getInstance(instanceId)
  if (!instance) throw new Error('Instance not found.')
  const modsDir = path.join(instance.path, 'mods')
  const mods = fs.existsSync(modsDir)
    ? fs.readdirSync(modsDir).filter((f) => f.endsWith('.jar'))
    : []
  const manifest: MoraltaPackManifest = {
    formatVersion: 1,
    name: instance.name,
    version: '1.0.0',
    author: 'You',
    description: instance.description ?? `Exported from ${instance.name}`,
    mcVersion: instance.mcVersion,
    loader: instance.loader,
    loaderVersion: instance.loaderVersion,
    mods: mods.map((fileName) => ({ fileName, sha1: sha1File(path.join(modsDir, fileName)) }))
  }
  const zip = new AdmZip()
  zip.addFile('moralta-pack.json', Buffer.from(JSON.stringify(manifest, null, 2)))
  for (const fileName of mods) zip.addFile(`mods/${fileName}`, fs.readFileSync(path.join(modsDir, fileName)))
  for (const folder of ['config', 'resourcepacks']) {
    const full = path.join(instance.path, folder)
    if (!fs.existsSync(full)) continue
    zip.addLocalFolder(full, `overrides/${folder}`)
  }
  const dest = destination ?? path.join(dirs.cache(), `${safeName(instance.name)}-${timestampName('pack', '.zip')}`)
  ensureDir(path.dirname(dest))
  zip.writeZip(dest)
  return dest
}

export async function createModpack(input: {
  name: string
  mcVersion: string
  loader: LoaderKind
  loaderVersion?: string
  description?: string
  sourceInstanceId?: string
  mods?: string[]
}): Promise<{ instanceId: string; manifestPath: string }> {
  const instance = await createInstance({
    name: input.name,
    mcVersion: input.mcVersion,
    loader: input.loader,
    loaderVersion: input.loaderVersion,
    description: input.description
  })
  const manifest: MoraltaPackManifest = {
    formatVersion: 1,
    name: input.name,
    version: '1.0.0',
    author: 'You',
    description: input.description ?? '',
    mcVersion: input.mcVersion,
    loader: input.loader,
    loaderVersion: input.loaderVersion,
    mods: []
  }
  if (input.sourceInstanceId && input.mods?.length) {
    const source = getInstance(input.sourceInstanceId)
    if (source) {
      const modsDir = path.join(source.path, 'mods')
      for (const fileName of input.mods) {
        const full = path.join(modsDir, fileName)
        if (!fs.existsSync(full)) continue
        const dest = path.join(instance.path, 'mods', fileName)
        ensureDir(path.dirname(dest))
        fs.copyFileSync(full, dest)
        manifest.mods.push({ fileName, sha1: sha1File(full) })
      }
    }
  }
  const manifestPath = path.join(instance.path, 'moralta-pack.json')
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2))
  return { instanceId: instance.id, manifestPath }
}

export async function modpackDetails(projectId: string): Promise<ProjectDetail> {
  return getProject(projectId, 'modpack')
}

export function packExportName(instanceId: string): string {
  const instance = getInstance(instanceId)
  return instance ? `${safeName(instance.name)}.zip` : 'modpack.zip'
}

export const modpackInstall = installCurseForgePack
