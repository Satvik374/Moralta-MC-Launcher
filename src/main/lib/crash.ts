import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import crypto from 'node:crypto'
import AdmZip from 'adm-zip'
import { getInstance, addCrash, getSettings } from './store'
import { dirs } from './paths'
import { javaMajorFor } from './java'
import type { CrashCause, CrashEntry, Instance } from '@shared/types'

interface Rule {
  pattern: RegExp
  title: string
  detail: string
  confidence: CrashCause['confidence']
  fixes: string[]
  action?: CrashCause['action']
}

const RULES: Rule[] = [
  {
    pattern: /UnsupportedClassVersionError|class file version (\d+)/i,
    title: 'Java version is too old',
    detail:
      'The game or a mod was compiled for a newer Java version than the one the launcher started. Minecraft 1.20.5+ needs Java 21, 1.18–1.20.4 needs Java 17, and 1.16 and older needs Java 8.',
    confidence: 'high',
    fixes: ['Point the instance at the correct Java version', 'Enable automatic Java downloads in Settings', 'Remove mods built for a newer Minecraft version'],
    action: 'open-java'
  },
  {
    pattern: /OutOfMemoryError|Java heap space|GC overhead limit/i,
    title: 'Ran out of memory',
    detail: 'The game hit the maximum heap size you allowed. Heavily modded packs and shaders need more than the default 2 GB.',
    confidence: 'high',
    fixes: ['Raise the maximum RAM for this instance', 'Remove memory-hungry shaders or mods', 'Close other applications before playing'],
    action: 'open-settings'
  },
  {
    pattern: /Invalid maximum heap size|Could not reserve enough space for object heap/i,
    title: 'Invalid or unavailable RAM allocation',
    detail: 'The requested heap size cannot be reserved. On 32-bit Java the limit is about 1.5 GB; on 64-bit systems check that the value is lower than physical RAM.',
    confidence: 'high',
    fixes: ['Install 64-bit Java', 'Lower the maximum RAM below your physical memory', 'Raise the -Xms value so it is not larger than -Xmx'],
    action: 'open-settings'
  },
  {
    pattern: /Missing or unsupported mandatory dependencies|which is missing!|requires .* which is not installed/i,
    title: 'A mod dependency is missing',
    detail: 'A loaded mod declares a required dependency that is absent from the mods folder, so the game refuses to start.',
    confidence: 'high',
    fixes: ['Open the dependency checker to see which mods are missing', 'Install the missing mods with one click', 'Make sure dependency mods are enabled'],
    action: 'open-mods'
  },
  {
    pattern: /Duplicate mods|duplicate modid|Found a duplicate mod|mod id .* is already registered/i,
    title: 'Two copies of the same mod are installed',
    detail: 'Two mod jars register the same mod ID. This usually happens after installing an update without removing the old jar.',
    confidence: 'high',
    fixes: ['Delete the older duplicate jar', 'Run the compatibility checker', 'Restore the last mods backup if unsure'],
    action: 'open-mods'
  },
  {
    pattern: /java\.lang\.NoSuchMethodError|NoClassDefFoundError|ClassNotFoundException|IncompatibleClassChangeError/i,
    title: 'Incompatible mod or loader version',
    detail: 'A class that a mod expects does not exist in this Minecraft or loader version. A mod built for a different game version is the usual cause.',
    confidence: 'medium',
    fixes: ['Check every mod supports this exact Minecraft version', 'Update the loader (Fabric/Forge) to the recommended build', 'Remove mods that were recently added'],
    action: 'open-mods'
  },
  {
    pattern: /mixin.*(apply|inject).*(failed|error)|MixinApplyError|MixinTransformerError/i,
    title: 'Mixin conflict between mods',
    detail: 'Two mods patch the same game code and their mixins collide. The crash report lists the offending mod and target class.',
    confidence: 'medium',
    fixes: ['Remove or update one of the conflicting mods', 'Check the crash report for the mod named in the mixin error', 'Try the latest build of both mods'],
    action: 'open-mods'
  },
  {
    pattern: /GLFW error|Failed to create window|Pixel format not accelerated|WGL|OpenGL.*(error|failed)|GLSL/i,
    title: 'Graphics driver problem',
    detail: 'The GPU driver could not create an OpenGL context. Shaders and Sodium/Iris make this much more likely on older drivers.',
    confidence: 'medium',
    fixes: ['Update your graphics driver', 'Disable shaders for this instance', 'Remove performance mods that hook rendering and retry'],
    action: 'open-shaders'
  },
  {
    pattern: /shader(s)? (failed|error)|Iris.*(exception|crash)|OptiFine.*(exception|crash)|could not compile shader/i,
    title: 'Shader pack crashed the renderer',
    detail: 'The active shader pack could not be compiled on this GPU or conflicts with the installed renderer mods.',
    confidence: 'high',
    fixes: ['Switch to a lighter shader pack', 'Update Iris or OptiFine', 'Disable the shader before launching again'],
    action: 'open-shaders'
  },
  {
    pattern: /Address already in use|Failed to bind to port|server is already running/i,
    title: 'Port conflict',
    detail: 'Another process (often a second game instance) already uses the port the game tried to open.',
    confidence: 'medium',
    fixes: ['Close any other running Minecraft instance', 'Restart the computer if the port stays busy'],
    action: 'open-logs'
  },
  {
    pattern: /UnknownHostException|Connection refused|Failed to connect|handshake.*failed|Timed out/i,
    title: 'Server connection problem',
    detail: 'The game could not reach the multiplayer server. The address may be wrong, the server offline, or your connection blocked.',
    confidence: 'medium',
    fixes: ['Check the server address and port', 'Try the ping checker on the Servers page', 'Disable VPN or firewall rules that block Java'],
    action: 'open-logs'
  },
  {
    pattern: /Failed to download|FileNotFoundException|NoSuchFileException.*\.jar|missing asset/i,
    title: 'Broken or missing game files',
    detail: 'A required library, asset or mod file is missing or corrupted. This can happen after an interrupted download.',
    confidence: 'high',
    fixes: ['Reinstall the instance from the Instances page', 'Verify your internet connection', 'Delete the instance libraries cache and relaunch'],
    action: 'open-settings'
  },
  {
    pattern: /Exception in thread "main"|A fatal error has been detected by the Java Runtime/i,
    title: 'The Java runtime crashed',
    detail: 'The JVM itself aborted, which points at a native library, a broken graphics driver, or corrupted game files rather than a normal mod error.',
    confidence: 'low',
    fixes: ['Check for broken native libraries in the instance', 'Update the graphics driver', 'Try a different Java build (Temurin or Microsoft OpenJDK)'],
    action: 'open-java'
  }
]

function readTail(file: string, maxBytes = 400_000): string {
  try {
    const stat = fs.statSync(file)
    const start = Math.max(0, stat.size - maxBytes)
    const fd = fs.openSync(file, 'r')
    const buffer = Buffer.alloc(stat.size - start)
    fs.readSync(fd, buffer, 0, buffer.length, start)
    fs.closeSync(fd)
    return buffer.toString('utf8')
  } catch {
    return ''
  }
}

function latestCrashReport(instance: Instance): string | undefined {
  const dir = path.join(instance.path, 'crash-reports')
  if (!fs.existsSync(dir)) return undefined
  const files = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.txt'))
    .map((f) => ({ name: f, time: fs.statSync(path.join(dir, f)).mtimeMs }))
    .sort((a, b) => b.time - a.time)
  return files[0] ? path.join(dir, files[0].name) : undefined
}

function latestGameLog(instance: Instance): string | undefined {
  const candidates = [path.join(instance.path, 'logs', 'latest.log'), path.join(dirs.logs(), instance.id)]
  for (const candidate of candidates) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate
  }
  const launchDir = path.join(dirs.logs(), instance.id)
  if (fs.existsSync(launchDir)) {
    const files = fs
      .readdirSync(launchDir)
      .map((f) => ({ name: f, time: fs.statSync(path.join(launchDir, f)).mtimeMs }))
      .sort((a, b) => b.time - a.time)
    if (files[0]) return path.join(launchDir, files[0].name)
  }
  return undefined
}

export function analyzeText(text: string, instance?: Instance): { headline: string; summary: string; causes: CrashCause[]; severity: CrashEntry['severity'] } {
  const causes: CrashCause[] = []
  for (const rule of RULES) {
    if (rule.pattern.test(text)) {
      causes.push({
        title: rule.title,
        detail: rule.detail,
        confidence: rule.confidence,
        fixes: rule.fixes,
        action: rule.action
      })
    }
  }
  const description = text.match(/Description:\s*(.+)/)?.[1]?.trim()
  const modMatch = text.match(/Mod ID:\s*(\S+)/i) ?? text.match(/mod (\S+) (?:requires|failed)/i)
  const javaMatch = text.match(/java\.version[^\d]*(\d+)/i)

  if (instance) {
    const required = javaMajorFor(instance.mcVersion)
    if (javaMatch && Number(javaMatch[1]) < required && !causes.some((c) => c.title === 'Java version is too old')) {
      causes.push({
        title: 'Wrong Java version for this Minecraft release',
        detail: `Minecraft ${instance.mcVersion} needs Java ${required} but the log reports Java ${javaMatch[1]}.`,
        confidence: 'high',
        fixes: [`Select Java ${required} for this instance`],
        action: 'open-java'
      })
    }
  }

  if (causes.length === 0) {
    causes.push({
      title: 'No known pattern matched',
      detail:
        'Moralta could not recognise the failure. Open the raw log to inspect the first exception, which usually names the mod or component at fault.',
      confidence: 'low',
      fixes: ['Read the log from the first "Caused by" line', 'Remove the most recently added mod and try again', 'Export a diagnostic report for support'],
      action: 'open-logs'
    })
  }

  const primary = causes[0]
  const headline = description ?? primary.title
  const summary =
    causes.length === 1
      ? primary.detail
      : `${primary.detail} ${causes.length - 1} other likely cause${causes.length > 2 ? 's were' : ' was'} detected.`

  return {
    headline,
    summary,
    causes,
    severity: primary.confidence === 'high' ? 'fatal' : primary.confidence === 'medium' ? 'error' : 'warning'
  }
}

export function analyzeCrash(instance: Instance, exitCode: number | null): CrashEntry {
  const reportFile = latestCrashReport(instance)
  const logFile = latestGameLog(instance)
  const reportText = reportFile ? readTail(reportFile, 200_000) : ''
  const logText = logFile ? readTail(logFile, 200_000) : ''
  const combined = `${reportText}\n${logText}`.trim()
  const analysis = analyzeText(combined || `Process exited with code ${exitCode}`, instance)
  const entry: CrashEntry = {
    id: crypto.randomUUID(),
    instanceId: instance.id,
    instanceName: instance.name,
    createdAt: Date.now(),
    exitCode,
    headline: analysis.headline,
    summary: analysis.summary,
    severity: analysis.severity,
    causes: analysis.causes,
    logFile,
    reportFile
  }
  addCrash(entry)
  return entry
}

export function analyzeLogFile(file: string, instanceId?: string): CrashEntry {
  const instance = instanceId ? getInstance(instanceId) : undefined
  const text = readTail(file, 300_000)
  const analysis = analyzeText(text, instance)
  return {
    id: crypto.randomUUID(),
    instanceId: instance?.id ?? '',
    instanceName: instance?.name ?? path.basename(file),
    createdAt: Date.now(),
    headline: analysis.headline,
    summary: analysis.summary,
    severity: analysis.severity,
    causes: analysis.causes,
    logFile: file
  }
}

export function exportDiagnostics(instanceId: string): string {
  const instance = getInstance(instanceId)
  if (!instance) throw new Error('Instance not found.')
  const settings = getSettings()
  const zip = new AdmZip()
  const summary = {
    generatedAt: new Date().toISOString(),
    launcher: { name: 'Moralta', version: '1.0.0' },
    instance: { ...instance, path: instance.path },
    system: {
      platform: process.platform,
      arch: process.arch,
      node: process.version,
      cpus: os.cpus()[0]?.model,
      totalRamMb: Math.round(os.totalmem() / 1024 / 1024)
    },
    settings: {
      ramMin: settings.ramMin,
      ramMax: settings.ramMax,
      javaArgs: settings.javaArgs,
      autoJava: settings.autoJava,
      autoDownloadJava: settings.autoDownloadJava
    }
  }
  zip.addFile('diagnostics.json', Buffer.from(JSON.stringify(summary, null, 2)))
  const logDir = path.join(instance.path, 'logs')
  if (fs.existsSync(logDir)) {
    for (const file of fs.readdirSync(logDir).slice(-5)) {
      const full = path.join(logDir, file)
      if (fs.statSync(full).isFile()) zip.addFile(`logs/${file}`, fs.readFileSync(full))
    }
  }
  const crashDir = path.join(instance.path, 'crash-reports')
  if (fs.existsSync(crashDir)) {
    for (const file of fs.readdirSync(crashDir).slice(-5)) {
      zip.addFile(`crash-reports/${file}`, fs.readFileSync(path.join(crashDir, file)))
    }
  }
  const modsDir = path.join(instance.path, 'mods')
  if (fs.existsSync(modsDir)) {
    const listing = fs.readdirSync(modsDir).map((name) => ({
      name,
      size: fs.statSync(path.join(modsDir, name)).size
    }))
    zip.addFile('mods.json', Buffer.from(JSON.stringify(listing, null, 2)))
  }
  const dest = path.join(dirs.diagnostics(), `moralta-diagnostics-${instance.name.replace(/\s+/g, '-')}-${Date.now()}.zip`)
  zip.writeZip(dest)
  return dest
}
