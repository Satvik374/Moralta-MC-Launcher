import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { dirs, ensureDir } from './paths'
import { fetchJson, runPool } from './http'
import type { JavaRuntime } from '@shared/types'

const JAVA_MANIFEST = 'https://launchermeta.mojang.com/v1/products/java-runtime/2ec0cc96c44e5a76b9c8b7c39df7210883d12871/all.json'

interface JavaManifestFile {
  type: 'file' | 'directory' | 'link'
  executable?: boolean
  downloads?: { raw?: { url: string; sha1: string; size: number } }
  target?: string
}

interface JavaManifest {
  files: Record<string, JavaManifestFile>
}

let cachedRuntimes: JavaRuntime[] | null = null

export function compareMcVersions(a: string, b: string): number {
  const parse = (v: string): number[] => {
    if (/^\d{2}w\d{2}[a-z]$/i.test(v)) return [99, 0, 0]
    return v.split(/[.-]/).map((p) => Number.parseInt(p, 10) || 0)
  }
  const left = parse(a)
  const right = parse(b)
  for (let i = 0; i < Math.max(left.length, right.length); i += 1) {
    const diff = (left[i] ?? 0) - (right[i] ?? 0)
    if (diff !== 0) return diff
  }
  return 0
}

export function javaMajorFor(mcVersion: string): number {
  if (compareMcVersions(mcVersion, '1.20.5') >= 0) return 21
  if (compareMcVersions(mcVersion, '1.18') >= 0) return 17
  if (compareMcVersions(mcVersion, '1.17') >= 0) return 16
  return 8
}

export function javaComponentForMajor(major: number): string {
  if (major >= 21) return 'java-runtime-delta'
  if (major >= 17) return 'java-runtime-gamma'
  if (major >= 16) return 'java-runtime-alpha'
  return 'jre-legacy'
}

function platformKey(): string {
  if (process.platform === 'win32') return process.arch === 'arm64' ? 'windows-arm64' : 'windows-x64'
  if (process.platform === 'darwin') return process.arch === 'arm64' ? 'mac-os-arm64' : 'mac-os'
  if (process.arch === 'arm64') return 'linux-arm64'
  return 'linux-x64'
}

async function inspectJava(javaPath: string, source: 'detected' | 'managed'): Promise<JavaRuntime | null> {
  return new Promise((resolve) => {
    const child = spawn(javaPath, ['-XshowSettings:properties', '-version'], { windowsHide: true })
    let output = ''
    const timer = setTimeout(() => {
      child.kill()
      resolve(null)
    }, 15000)
    child.stdout.on('data', (d: Buffer) => (output += d.toString('utf8')))
    child.stderr.on('data', (d: Buffer) => (output += d.toString('utf8')))
    child.on('error', () => {
      clearTimeout(timer)
      resolve(null)
    })
    child.on('close', () => {
      clearTimeout(timer)
      const read = (key: string): string | undefined =>
        output.match(new RegExp(`${key}\\s*=\\s*(.+)`))?.[1]?.trim()
      const specVersion = read('java\\.specification\\.version') ?? read('java\\.version')
      if (!specVersion) {
        resolve(null)
        return
      }
      // Java 8 and older report themselves as "1.8" — the major version is the second component.
      const parts = specVersion.split('.')
      const major = parts[0] === '1' ? Number.parseInt(parts[1] ?? '8', 10) : Number.parseInt(parts[0], 10)
      resolve({
        path: javaPath,
        version: read('java\\.version') ?? specVersion,
        major: Number.isFinite(major) ? major : 8,
        arch: read('os\\.arch') ?? process.arch,
        vendor: read('java\\.vendor') ?? 'Unknown',
        source
      })
    })
  })
}

function candidateJavaPaths(): string[] {
  const candidates: string[] = []
  const exe = process.platform === 'win32' ? 'java.exe' : 'java'
  if (process.env.JAVA_HOME) candidates.push(path.join(process.env.JAVA_HOME, 'bin', exe))
  if (process.env.PATH) {
    for (const dir of process.env.PATH.split(path.delimiter)) {
      if (dir) candidates.push(path.join(dir, exe))
    }
  }
  if (process.platform === 'win32') {
    const roots = [
      'C:\\Program Files\\Java',
      'C:\\Program Files\\Eclipse Adoptium',
      'C:\\Program Files\\Microsoft',
      'C:\\Program Files\\Zulu',
      'C:\\Program Files\\BellSoft',
      'C:\\Program Files\\Amazon Corretto',
      'C:\\Program Files (x86)\\Java'
    ]
    for (const root of roots) {
      try {
        for (const entry of fs.readdirSync(root)) {
          candidates.push(path.join(root, entry, 'bin', 'java.exe'))
        }
      } catch {
        /* directory not present */
      }
    }
    try {
      const jdks = path.join(process.env.USERPROFILE ?? '', '.jdks')
      for (const entry of fs.readdirSync(jdks)) candidates.push(path.join(jdks, entry, 'bin', 'java.exe'))
    } catch {
      /* no user jdks */
    }
  } else {
    if (process.platform === 'darwin') candidates.push('/usr/bin/java')
    try {
      for (const entry of fs.readdirSync('/usr/lib/jvm')) {
        candidates.push(path.join('/usr/lib/jvm', entry, 'bin', 'java'))
      }
    } catch {
      /* no jvm dir */
    }
  }
  return candidates
}

function managedJavaExecutables(): string[] {
  const results: string[] = []
  const exe = process.platform === 'win32' ? 'java.exe' : 'java'
  const walk = (dir: string, depth: number): void => {
    if (depth > 6) return
    let entries: fs.Dirent[]
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) walk(full, depth + 1)
      else if (entry.name === exe && path.basename(dir) === 'bin') results.push(full)
    }
  }
  walk(dirs.java(), 0)
  return results
}

export async function detectJavaRuntimes(force = false): Promise<JavaRuntime[]> {
  if (cachedRuntimes && !force) return cachedRuntimes
  const found = new Map<string, JavaRuntime>()
  const paths = [...managedJavaExecutables(), ...candidateJavaPaths()]
  const inspected = await Promise.all(
    paths.map(async (p) => {
      if (!fs.existsSync(p)) return null
      return inspectJava(p, managedJavaExecutables().includes(p) ? 'managed' : 'detected')
    })
  )
  for (const runtime of inspected) {
    if (!runtime) continue
    if (!found.has(runtime.path)) found.set(runtime.path, runtime)
  }
  cachedRuntimes = Array.from(found.values()).sort((a, b) => b.major - a.major)
  return cachedRuntimes
}

export function clearJavaCache(): void {
  cachedRuntimes = null
}

export async function downloadJavaRuntime(
  major: number,
  onProgress?: (stage: string, current: number, total: number) => void
): Promise<JavaRuntime> {
  const component = javaComponentForMajor(major)
  const manifest = await fetchJson<Record<string, Record<string, { manifest: { url: string }; version: { name: string } }[]>>>(
    JAVA_MANIFEST
  )
  const key = platformKey()
  const platform = manifest[key] ?? manifest[key.replace('x64', 'x86')] ?? manifest['windows-x64']
  if (!platform) throw new Error('No Java runtime is published for this platform.')
  const entries = platform[component] ?? platform['java-runtime-gamma'] ?? platform['jre-legacy']
  if (!entries?.length) throw new Error(`Mojang does not publish ${component} for this platform.`)
  const runtimeManifest = await fetchJson<JavaManifest>(entries[0].manifest.url)
  const base = path.join(dirs.java(), component, key, component)
  ensureDir(base)
  const fileEntries = Object.entries(runtimeManifest.files).filter(
    ([, file]) => file.type === 'file' && file.downloads?.raw
  )
  let done = 0
  await runPool(
    fileEntries,
    12,
    async ([relative, file]) => {
      const dest = path.join(base, relative)
      const raw = file.downloads?.raw
      if (!raw) return
      if (fs.existsSync(dest) && fs.statSync(dest).size === raw.size) return
      ensureDir(path.dirname(dest))
      const res = await fetch(raw.url)
      if (!res.ok) throw new Error(`Java download failed (${res.status})`)
      const buffer = Buffer.from(await res.arrayBuffer())
      fs.writeFileSync(dest, buffer)
      if (file.executable && process.platform !== 'win32') {
        try {
          fs.chmodSync(dest, 0o755)
        } catch {
          /* ignore */
        }
      }
    },
    (n, total) => {
      done = n
      onProgress?.('Downloading Java runtime', done, total)
    }
  )
  const exeName = process.platform === 'win32' ? 'java.exe' : 'java'
  const javaPath = path.join(base, 'bin', exeName)
  if (!fs.existsSync(javaPath)) {
    const found = managedJavaExecutables().find((p) => p.includes(component))
    if (!found) throw new Error('Java runtime downloaded but the executable was not found.')
    return { path: found, version: entries[0].version.name, major, arch: process.arch, vendor: 'Mojang', source: 'managed' }
  }
  cachedRuntimes = null
  const inspected = await inspectJava(javaPath, 'managed')
  return (
    inspected ?? {
      path: javaPath,
      version: entries[0].version.name,
      major,
      arch: process.arch,
      vendor: 'Mojang',
      source: 'managed'
    }
  )
}

export async function resolveJava(
  mcVersion: string,
  preferredPath: string | undefined,
  autoDownload: boolean,
  onProgress?: (stage: string, current: number, total: number) => void
): Promise<{ path: string; major: number; matches: boolean }> {
  const required = javaMajorFor(mcVersion)
  const runtimes = await detectJavaRuntimes(true)
  if (preferredPath && fs.existsSync(preferredPath)) {
    const exact = runtimes.find((r) => r.path === preferredPath)
    return { path: preferredPath, major: exact?.major ?? required, matches: !exact || exact.major >= required }
  }
  const matching = runtimes.filter((r) => r.major >= required).sort((a, b) => a.major - b.major)
  if (matching.length) return { path: matching[0].path, major: matching[0].major, matches: true }
  if (autoDownload) {
    const runtime = await downloadJavaRuntime(required, onProgress)
    return { path: runtime.path, major: runtime.major, matches: true }
  }
  const best = runtimes[0]
  if (best) return { path: best.path, major: best.major, matches: false }
  throw new Error(
    `Minecraft ${mcVersion} needs Java ${required}, but no Java runtime was found. Install Java ${required} or enable automatic Java downloads in Settings.`
  )
}
