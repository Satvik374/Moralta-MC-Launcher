import os from 'node:os'
import fs from 'node:fs'
import path from 'node:path'
import { exec } from 'node:child_process'
import { app } from 'electron'
import { dataDir } from './paths'
import { detectJavaRuntimes } from './java'
import { getActiveAccountRecord } from './store'
import type { SystemInfo, SystemStats } from '@shared/types'

let gpuName: string | null = null

function runPowerShell(script: string): Promise<string> {
  return new Promise((resolve) => {
    exec(
      `powershell.exe -NoProfile -NonInteractive -Command "${script.replace(/"/g, '\\"')}"`,
      { timeout: 8000, windowsHide: true },
      (error, stdout) => resolve(error ? '' : stdout)
    )
  })
}

const VIRTUAL_GPU = /microsoft basic|remote display|virtual|vmware|hyper-v|citrix|parsec|swiftshader|llvmpipe|spacedesk/i
const DISCRETE_GPU = /nvidia|geforce|rtx|gtx|quadro|radeon\s+(rx|pro|vii)|firepro|intel\s+arc/i

/**
 * Windows hybrid laptops expose the integrated adapter first (Intel Graphics,
 * Intel UHD, AMD Radeon Graphics). Pick the dedicated card instead of blindly
 * taking the first entry, and keep the remaining adapter as context.
 */
function pickGpu(names: string[]): string {
  const real = names.map((name) => name.trim()).filter((name) => name && !VIRTUAL_GPU.test(name))
  if (!real.length) return names.find((name) => name.trim())?.trim() ?? 'Unknown GPU'
  const primary = real.find((name) => DISCRETE_GPU.test(name)) ?? real[0]
  const secondary = real.find((name) => name !== primary)
  return secondary ? `${primary} (+ ${secondary})` : primary
}

async function detectGpu(): Promise<string> {
  if (gpuName) return gpuName
  if (process.platform === 'win32') {
    const output = await runPowerShell('Get-CimInstance Win32_VideoController | Select-Object -ExpandProperty Name')
    gpuName = pickGpu(output.split(/\r?\n/))
    return gpuName
  }
  if (process.platform === 'darwin') {
    gpuName = 'Apple integrated GPU'
    return gpuName
  }
  try {
    const drm = '/sys/class/drm'
    for (const entry of fs.readdirSync(drm)) {
      if (entry.startsWith('card') && !entry.includes('-')) {
        const vendor = fs.readFileSync(path.join(drm, entry, 'device', 'vendor'), 'utf8').trim()
        gpuName = vendor === '0x10de' ? 'NVIDIA GPU' : vendor === '0x1002' ? 'AMD GPU' : 'Intel GPU'
        break
      }
    }
  } catch {
    /* fall through */
  }
  gpuName = gpuName ?? 'Unknown GPU'
  return gpuName
}

let lastCpuTimes: { idle: number; total: number } | null = null

function cpuSnapshot(): { idle: number; total: number } {
  let idle = 0
  let total = 0
  for (const cpu of os.cpus()) {
    for (const value of Object.values(cpu.times)) total += value
    idle += cpu.times.idle
  }
  return { idle, total }
}

function cpuPercent(): number {
  const now = cpuSnapshot()
  if (!lastCpuTimes) {
    lastCpuTimes = now
    return 0
  }
  const idleDelta = now.idle - lastCpuTimes.idle
  const totalDelta = now.total - lastCpuTimes.total
  lastCpuTimes = now
  if (totalDelta <= 0) return 0
  return Math.max(0, Math.min(100, Math.round((1 - idleDelta / totalDelta) * 100)))
}

let cachedJava = 0

export async function systemInfo(): Promise<SystemInfo> {
  const java = await detectJavaRuntimes(false)
  cachedJava = java.length
  return {
    os: `${process.platform} ${os.release()}`,
    arch: process.arch,
    cpu: os.cpus()[0]?.model ?? 'Unknown CPU',
    cpuCores: os.cpus().length,
    totalRamMb: Math.round(os.totalmem() / 1024 / 1024),
    freeRamMb: Math.round(os.freemem() / 1024 / 1024),
    gpu: await detectGpu(),
    java,
    appVersion: app.getVersion(),
    dataDir: dataDir(),
    activeInstanceId: undefined
  }
}

/** Counts java processes from tasklist on Windows without blocking the UI for long. */
async function javaProcessInfo(): Promise<{ count: number; memoryMb: number }> {
  if (process.platform !== 'win32') {
    return { count: 0, memoryMb: 0 }
  }
  return new Promise((resolve) => {
    exec('tasklist /fi "imagename eq javaw.exe" /fo csv /nh', { timeout: 4000, windowsHide: true }, (error, stdout) => {
      if (error || !stdout) {
        resolve({ count: 0, memoryMb: 0 })
        return
      }
      const lines = stdout.split(/\r?\n/).filter((line) => line.toLowerCase().includes('javaw.exe'))
      let memoryKb = 0
      for (const line of lines) {
        const columns = line.split('","').map((c) => c.replace(/^"|"$/g, ''))
        const mem = columns[4]?.replace(/[^\d]/g, '')
        if (mem) memoryKb += Number(mem)
      }
      resolve({ count: lines.length, memoryMb: Math.round(memoryKb / 1024) })
    })
  })
}

export async function systemStats(): Promise<SystemStats> {
  const processes = await javaProcessInfo()
  return {
    cpuPercent: cpuPercent(),
    usedRamMb: Math.round((os.totalmem() - os.freemem()) / 1024 / 1024),
    totalRamMb: Math.round(os.totalmem() / 1024 / 1024),
    gpu: await detectGpu(),
    javaProcesses: processes.count,
    gameRamMb: processes.memoryMb || undefined,
    timestamp: Date.now()
  }
}

export function activeAccountSummary(): string | undefined {
  const account = getActiveAccountRecord()
  return account?.name
}

export function javaCount(): number {
  return cachedJava
}
