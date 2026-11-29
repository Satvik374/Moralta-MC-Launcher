import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'
import AdmZip from 'adm-zip'
import { dataDir, dirs, ensureDir, exists, readJson, writeJson } from './paths'
import { fetchJson, downloadFile, runPool } from './http'
import {
  classifierForOs,
  currentOsName,
  getBaseVersionJson,
  mavenPathFromName,
  resolveVersionChain,
  rulesAllow,
  getVersionManifest
} from './mojang'
import type { Library, VersionJson } from './mojang'
import { emitProgress } from './bus'
import { compareMcVersions } from './java'
import type { Instance, LoaderKind, Settings } from '@shared/types'

const librariesDir = (): string => path.join(dataDir(), 'libraries')
const versionsDir = (): string => path.join(dataDir(), 'versions')
const assetsDir = (): string => dirs.assets()

export type ProgressFn = (stage: string, current: number, total: number, label?: string) => void

export function loaderVersionId(instance: Instance): string {
  if (instance.loader === 'vanilla') return instance.mcVersion
  if (instance.loader === 'fabric') return `fabric-loader-${instance.loaderVersion}-${instance.mcVersion}`
  if (instance.loader === 'quilt') return `quilt-loader-${instance.loaderVersion}-${instance.mcVersion}`
  if (instance.loader === 'forge') return `${instance.mcVersion}-forge-${instance.loaderVersion}`
  if (instance.loader === 'neoforge') {
    return compareMcVersions(instance.mcVersion, '1.20.5') >= 0
      ? `neoforge-${instance.loaderVersion}`
      : `${instance.mcVersion}-forge-${instance.loaderVersion}`
  }
  if (instance.loader === 'optifine') return `${instance.mcVersion}-OptiFine_${instance.loaderVersion}`
  return instance.mcVersion
}

export async function listLoaderVersions(
  loader: LoaderKind,
  mcVersion: string
): Promise<{ version: string; label: string; stable: boolean }[]> {
  try {
    if (loader === 'fabric') {
      const data = await fetchJson<{ loader: { version: string; stable: boolean } }[]>(
        `https://meta.fabricmc.net/v2/versions/loader/${encodeURIComponent(mcVersion)}`
      )
      return data.map((entry) => ({
        version: entry.loader.version,
        label: `Fabric ${entry.loader.version}`,
        stable: entry.loader.stable
      }))
    }
    if (loader === 'quilt') {
      const data = await fetchJson<{ loader: { version: string; stable?: boolean } }[]>(
        `https://meta.quiltmc.org/v3/versions/loader/${encodeURIComponent(mcVersion)}`
      )
      return data.map((entry) => ({
        version: entry.loader.version,
        label: `Quilt ${entry.loader.version}`,
        stable: entry.loader.stable ?? true
      }))
    }
    if (loader === 'forge') {
      const data = await fetchJson<Record<string, string[]>>(
        'https://files.minecraftforge.net/net/minecraftforge/forge/maven-metadata.json'
      )
      const list = data[mcVersion] ?? []
      return list
        .map((full) => {
          const version = full.includes('-') ? full.split('-').slice(1).join('-') : full
          return { version, label: `Forge ${version}`, stable: !version.includes('beta') }
        })
        .reverse()
    }
    if (loader === 'neoforge') {
      const data = await fetchJson<{ versions: string[] }>(
        'https://maven.neoforged.net/releases/net/neoforged/neoforge/maven-metadata.json'
      )
      const prefix = mcVersion.replace(/^1\./, '')
      const matches = data.versions
        .filter((v) => v.startsWith(`${prefix}.`))
        .map((v) => ({ version: v, label: `NeoForge ${v}`, stable: !v.includes('beta') }))
        .reverse()
      if (matches.length) return matches
      const legacy = await fetchJson<{ versions: string[] }>(
        'https://maven.neoforged.net/releases/net/neoforged/forge/maven-metadata.json'
      )
      return legacy.versions
        .filter((v) => v.startsWith(`${mcVersion}-`))
        .map((v) => ({ version: v.replace(`${mcVersion}-`, ''), label: `NeoForge ${v}`, stable: true }))
        .reverse()
    }
  } catch (error) {
    throw new Error(`Could not fetch ${loader} versions: ${(error as Error).message}`)
  }
  return []
}

function clientJarPath(mcVersion: string): string {
  return path.join(versionsDir(), mcVersion, `${mcVersion}.jar`)
}

async function installVersionJson(mcVersion: string, onProgress: ProgressFn): Promise<VersionJson> {
  const json = await getBaseVersionJson(mcVersion)
  const target = path.join(versionsDir(), mcVersion, `${mcVersion}.json`)
  ensureDir(path.dirname(target))
  writeJson(target, json)
  onProgress('Preparing version metadata', 1, 1, json.id)
  if (json.downloads?.client) {
    await downloadFile({
      url: json.downloads.client.url,
      dest: clientJarPath(mcVersion),
      sha1: json.downloads.client.sha1,
      size: json.downloads.client.size,
      label: `client-${mcVersion}.jar`
    })
  }
  return json
}

function libraryArtifact(lib: Library): { path: string; url: string; sha1?: string } | null {
  if (!rulesAllow(lib.rules)) return null
  const artifact = lib.downloads?.artifact
  if (artifact) return { path: artifact.path, url: artifact.url, sha1: artifact.sha1 }
  if (lib.name && lib.url) {
    const relative = mavenPathFromName(lib.name)
    return { path: relative, url: `${lib.url.replace(/\/?$/, '/')}${relative}` }
  }
  return null
}

function nativeArtifact(lib: Library): { path: string; url: string; sha1?: string } | null {
  if (!rulesAllow(lib.rules)) return null
  const classifier = classifierForOs(lib)
  if (!classifier) return null
  const download = lib.downloads?.classifiers?.[classifier]
  if (download) return { path: download.path, url: download.url, sha1: download.sha1 }
  if (lib.name) {
    const base = lib.name.includes(':') ? lib.name.split(':').slice(0, 3).join(':') : lib.name
    const relative = mavenPathFromName(`${base}:${classifier}`)
    const repo = lib.url ?? 'https://libraries.minecraft.net/'
    return { path: relative, url: `${repo.replace(/\/?$/, '/')}${relative}` }
  }
  return null
}

async function installLibraries(json: VersionJson, concurrency: number, onProgress: ProgressFn): Promise<void> {
  const libs = (json.libraries ?? []).filter((lib) => rulesAllow(lib.rules))
  const artifacts: { path: string; url: string; sha1?: string }[] = []
  for (const lib of libs) {
    const artifact = libraryArtifact(lib)
    if (artifact) artifacts.push(artifact)
    const native = nativeArtifact(lib)
    if (native) artifacts.push(native)
  }
  const unique = new Map(artifacts.map((a) => [a.path, a]))
  const list = Array.from(unique.values())
  let done = 0
  await runPool(
    list,
    concurrency,
    async (artifact) => {
      await downloadFile({
        url: artifact.url,
        dest: path.join(librariesDir(), artifact.path),
        sha1: artifact.sha1,
        label: artifact.path
      })
    },
    (n, total) => {
      done = n
      onProgress('Downloading libraries', done, total)
    }
  )
  if (list.length === 0) onProgress('Downloading libraries', 1, 1)
}

async function installNatives(json: VersionJson, versionId: string, onProgress: ProgressFn): Promise<string> {
  const nativesDir = path.join(versionsDir(), versionId, 'natives')
  ensureDir(nativesDir)
  const natives = (json.libraries ?? []).filter((lib) => lib.natives && rulesAllow(lib.rules))
  if (!natives.length) return nativesDir
  const tasks: { lib: Library; classifier: string }[] = []
  for (const lib of natives) {
    const classifier = classifierForOs(lib)
    if (classifier) tasks.push({ lib, classifier })
  }
  let index = 0
  for (const { lib, classifier } of tasks) {
    index += 1
    onProgress('Extracting natives', index, tasks.length)
    const download = lib.downloads?.classifiers?.[classifier]
    const jarPath = download
      ? path.join(librariesDir(), download.path)
      : path.join(librariesDir(), mavenPathFromName(`${lib.name.split(':').slice(0, 3).join(':')}:${classifier}`))
    if (!exists(jarPath)) continue
    try {
      const zip = new AdmZip(jarPath)
      const exclude = lib.extract?.exclude ?? ['META-INF/']
      for (const entry of zip.getEntries()) {
        if (entry.isDirectory) continue
        if (exclude.some((prefix) => entry.entryName.startsWith(prefix))) continue
        const dest = path.join(nativesDir, path.basename(entry.entryName))
        fs.writeFileSync(dest, entry.getData())
      }
    } catch {
      /* a broken native archive should not abort the whole install */
    }
  }
  return nativesDir
}

interface AssetObject {
  hash: string
  size: number
}

interface AssetIndex {
  objects: Record<string, AssetObject>
  virtual?: boolean
  map_to_resources?: boolean
}

export async function installAssets(
  mcVersion: string,
  concurrency: number,
  onProgress: ProgressFn,
  gameDir?: string
): Promise<void> {
  const json = await getBaseVersionJson(mcVersion)
  if (!json.assetIndex) return
  const indexDir = path.join(assetsDir(), 'indexes')
  ensureDir(indexDir)
  const indexPath = path.join(indexDir, `${json.assetIndex.id}.json`)
  if (!exists(indexPath)) {
    await downloadFile({
      url: json.assetIndex.url,
      dest: indexPath,
      sha1: json.assetIndex.sha1,
      size: json.assetIndex.size,
      label: `assets-${json.assetIndex.id}.json`
    })
  }
  const index = readJson<AssetIndex>(indexPath, { objects: {} })
  const entries = Object.values(index.objects)
  let done = 0
  await runPool(
    entries,
    Math.max(8, concurrency),
    async (object) => {
      const prefix = object.hash.slice(0, 2)
      const dest = path.join(assetsDir(), 'objects', prefix, object.hash)
      const url = `https://resources.download.minecraft.net/${prefix}/${object.hash}`
      await downloadFile({ url, dest, sha1: object.hash, size: object.size, label: object.hash })
    },
    (n, total) => {
      done = n
      onProgress('Downloading assets', done, total)
    }
  )
  if (!entries.length) onProgress('Downloading assets', 1, 1)
  if ((index.virtual || index.map_to_resources) && gameDir) {
    const target = index.map_to_resources ? path.join(gameDir, 'resources') : path.join(assetsDir(), 'virtual', 'legacy')
    for (const [name, object] of Object.entries(index.objects)) {
      const source = path.join(assetsDir(), 'objects', object.hash.slice(0, 2), object.hash)
      const dest = path.join(target, name)
      if (!exists(dest)) {
        ensureDir(path.dirname(dest))
        try {
          fs.copyFileSync(source, dest)
        } catch {
          /* ignore missing asset */
        }
      }
    }
  }
  if (json.logging?.client) {
    const logConfig = path.join(assetsDir(), 'log_configs', json.logging.client.file.id)
    try {
      await downloadFile({
        url: json.logging.client.file.url,
        dest: logConfig,
        sha1: json.logging.client.file.sha1,
        size: json.logging.client.file.size,
        label: json.logging.client.file.id
      })
    } catch {
      /* logging config is optional */
    }
  }
}

export async function ensureBaseInstalled(
  mcVersion: string,
  settings: Settings,
  onProgress: ProgressFn
): Promise<void> {
  const json = await installVersionJson(mcVersion, onProgress)
  if (json.downloads?.client && !exists(clientJarPath(mcVersion))) {
    await downloadFile({
      url: json.downloads.client.url,
      dest: clientJarPath(mcVersion),
      sha1: json.downloads.client.sha1,
      size: json.downloads.client.size,
      label: `client-${mcVersion}.jar`
    })
  }
  await installLibraries(json, settings.downloadConcurrency, onProgress)
  await installAssets(mcVersion, settings.downloadConcurrency, onProgress)
}

async function installFabricLike(
  instance: Instance,
  loader: 'fabric' | 'quilt',
  onProgress: ProgressFn
): Promise<void> {
  const base =
    loader === 'fabric' ? 'https://meta.fabricmc.net/v2/versions/loader' : 'https://meta.quiltmc.org/v3/versions/loader'
  let profile: VersionJson & { libraries?: Library[] }
  if (!instance.loaderVersion) {
    const versions = await listLoaderVersions(loader, instance.mcVersion)
    const stable = versions.find((v) => v.stable) ?? versions[0]
    if (!stable) throw new Error(`No ${loader} loader is available for Minecraft ${instance.mcVersion}.`)
    instance.loaderVersion = stable.version
  }
  try {
    profile = await fetchJson<VersionJson>(
      `${base}/${encodeURIComponent(instance.mcVersion)}/${encodeURIComponent(instance.loaderVersion)}/profile/json`
    )
  } catch (error) {
    throw new Error(`Could not download the ${loader} profile: ${(error as Error).message}`)
  }
  const id = loaderVersionId(instance)
  const targetDir = path.join(versionsDir(), id)
  ensureDir(targetDir)
  writeJson(path.join(targetDir, `${id}.json`), profile)
  onProgress('Installing loader', 1, 2)
  const libs = (profile.libraries ?? []).map((lib) => libraryArtifact(lib)).filter(Boolean) as {
    path: string
    url: string
    sha1?: string
  }[]
  let done = 0
  await runPool(
    libs,
    8,
    async (artifact) => {
      await downloadFile({
        url: artifact.url,
        dest: path.join(librariesDir(), artifact.path),
        sha1: artifact.sha1,
        label: artifact.path
      })
    },
    (n, total) => {
      done = n
      onProgress('Installing loader libraries', done, total)
    }
  )
}

function forgeInstallerUrl(loader: 'forge' | 'neoforge', mcVersion: string, version: string): string {
  if (loader === 'forge') {
    return `https://maven.minecraftforge.net/net/minecraftforge/forge/${mcVersion}-${version}/forge-${mcVersion}-${version}-installer.jar`
  }
  if (compareMcVersions(mcVersion, '1.20.5') >= 0) {
    return `https://maven.neoforged.net/releases/net/neoforged/neoforge/${version}/neoforge-${version}-installer.jar`
  }
  return `https://maven.neoforged.net/releases/net/neoforged/forge/${mcVersion}-${version}/forge-${mcVersion}-${version}-installer.jar`
}

async function runInstallerJar(
  jar: string,
  javaPath: string,
  onProgress: ProgressFn
): Promise<void> {
  ensureProfilesFile()
  onProgress('Running loader installer', 0, 1)
  await new Promise<void>((resolve, reject) => {
    const child = spawn(javaPath, ['-jar', jar, '--installClient', dataDir()], {
      cwd: dataDir(),
      windowsHide: true
    })
    let output = ''
    child.stdout.on('data', (d: Buffer) => (output += d.toString('utf8')))
    child.stderr.on('data', (d: Buffer) => (output += d.toString('utf8')))
    child.on('error', reject)
    child.on('close', (code) => {
      if (code === 0) resolve()
      else reject(new Error(`Installer exited with code ${code}. ${output.slice(-800)}`))
    })
    setTimeout(() => {
      if (!child.killed) child.kill()
    }, 10 * 60 * 1000)
  })
  onProgress('Running loader installer', 1, 1)
}

function ensureProfilesFile(): void {
  const profilesPath = path.join(dataDir(), 'launcher_profiles.json')
  if (!exists(profilesPath)) {
    writeJson(profilesPath, {
      profiles: {},
      selectedProfile: '',
      clientToken: '',
      authenticationDatabase: {},
      launcherVersion: { name: 'Moralta', format: 21 }
    })
  }
}

async function installForgeLike(
  instance: Instance,
  loader: 'forge' | 'neoforge',
  javaPath: string,
  onProgress: ProgressFn
): Promise<void> {
  if (!instance.loaderVersion) {
    const versions = await listLoaderVersions(loader, instance.mcVersion)
    const stable = versions.find((v) => v.stable) ?? versions[0]
    if (!stable) throw new Error(`No ${loader} installer is published for Minecraft ${instance.mcVersion}.`)
    instance.loaderVersion = stable.version
  }
  const id = loaderVersionId(instance)
  const versionJson = path.join(versionsDir(), id, `${id}.json`)
  if (exists(versionJson)) {
    onProgress('Loader already installed', 1, 1, id)
    return
  }
  const jarDir = path.join(dirs.meta(), 'installers')
  ensureDir(jarDir)
  const jarPath = path.join(jarDir, `${id}-installer.jar`)
  const url = forgeInstallerUrl(loader, instance.mcVersion, instance.loaderVersion)
  await downloadFile({ url, dest: jarPath, label: `${id}-installer.jar` })
  await runInstallerJar(jarPath, javaPath, onProgress)
  if (!exists(versionJson)) {
    throw new Error(
      `The ${loader} installer finished but no version profile was created. Check the installer output in the launcher log.`
    )
  }
  const installed = readJson<VersionJson>(versionJson, { id, mainClass: '' } as VersionJson)
  await installLibraries(installed, 8, onProgress)
}

/** Locates an OptiFine installer the user dropped into the meta/optifine folder or runs an existing profile. */
export async function installOptiFine(
  instance: Instance,
  javaPath: string,
  onProgress: ProgressFn
): Promise<string> {
  const id = loaderVersionId(instance)
  const target = path.join(versionsDir(), id, `${id}.json`)
  if (exists(target)) return id
  const dir = path.join(dirs.meta(), 'optifine')
  ensureDir(dir)
  const candidates = fs
    .readdirSync(dir)
    .filter((f) => f.toLowerCase().endsWith('.jar'))
    .map((f) => path.join(dir, f))
    .filter((f) => f.includes(instance.mcVersion))
  if (!candidates.length) {
    throw new Error(
      `OptiFine installers cannot be downloaded automatically. Download OptiFine for ${instance.mcVersion} from optifine.net, place the jar in ${dir}, and install again.`
    )
  }
  await runInstallerJar(candidates[candidates.length - 1], javaPath, onProgress)
  if (!exists(target)) {
    const versions = fs.existsSync(versionsDir()) ? fs.readdirSync(versionsDir()) : []
    const match = versions.find((v) => v.startsWith(`${instance.mcVersion}-OptiFine`))
    if (match) return match
    throw new Error('The OptiFine installer did not create a launcher profile.')
  }
  return id
}

export async function ensureInstanceReady(
  instance: Instance,
  settings: Settings,
  javaPath: string,
  report: (stage: string, current: number, total: number) => void
): Promise<void> {
  const onProgress: ProgressFn = (stage, current, total, label) => {
    report(stage, current, total)
    emitProgress({
      id: `install-${instance.id}`,
      label: label ?? instance.name,
      stage,
      current,
      total
    })
  }
  await ensureBaseInstalled(instance.mcVersion, settings, onProgress)
  if (instance.loader === 'fabric' || instance.loader === 'quilt') {
    await installFabricLike(instance, instance.loader, onProgress)
  } else if (instance.loader === 'forge' || instance.loader === 'neoforge') {
    await installForgeLike(instance, instance.loader, javaPath, onProgress)
  } else if (instance.loader === 'optifine') {
    await installOptiFine(instance, javaPath, onProgress)
  }
  const json = await resolveVersionChain(loaderVersionId(instance))
  await installNatives(json, loaderVersionId(instance), onProgress)
  await installAssets(instance.mcVersion, settings.downloadConcurrency, onProgress, instance.path)
}

export async function versionIsInstalled(instance: Instance): Promise<boolean> {
  const id = loaderVersionId(instance)
  const jsonPath = path.join(versionsDir(), id, `${id}.json`)
  if (!exists(jsonPath)) return false
  const baseJar = clientJarPath(instance.mcVersion)
  return exists(baseJar)
}

export function classpathFor(json: VersionJson & { chain?: string[] }, mcVersion: string): string {
  const entries: string[] = []
  for (const lib of json.libraries ?? []) {
    if (!rulesAllow(lib.rules)) continue
    const artifact = libraryArtifact(lib)
    const relative = artifact?.path ?? (lib.name ? mavenPathFromName(lib.name) : null)
    if (!relative) continue
    const full = path.join(librariesDir(), relative)
    if (exists(full)) entries.push(full)
  }
  const jar = clientJarPath(mcVersion)
  if (exists(jar)) entries.push(jar)
  const deduped = Array.from(new Set(entries))
  return deduped.join(process.platform === 'win32' ? ';' : ':')
}

export { librariesDir as globalLibraryDir, versionsDir as globalVersionsDir, assetsDir as globalAssetsDir, clientJarPath }
