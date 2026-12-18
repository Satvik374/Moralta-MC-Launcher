import { app } from 'electron'
import path from 'node:path'
import fs from 'node:fs'

export function dataDir(): string {
  return app.getPath('userData')
}

export const dirs = {
  root: () => dataDir(),
  instances: () => path.join(dataDir(), 'instances'),
  meta: () => path.join(dataDir(), 'meta'),
  cache: () => path.join(dataDir(), 'cache'),
  java: () => path.join(dataDir(), 'java'),
  logs: () => path.join(dataDir(), 'logs'),
  backups: () => path.join(dataDir(), 'backups'),
  skins: () => path.join(dataDir(), 'skins'),
  diagnostics: () => path.join(dataDir(), 'diagnostics'),
  assets: () => path.join(dataDir(), 'assets'),
  chats: () => path.join(dataDir(), 'chats')
}

export function ensureDirs(): void {
  for (const dir of Object.values(dirs)) {
    fs.mkdirSync(dir(), { recursive: true })
  }
}

export function ensureDir(p: string): string {
  fs.mkdirSync(p, { recursive: true })
  return p
}

export function exists(p: string): boolean {
  try {
    fs.accessSync(p)
    return true
  } catch {
    return false
  }
}

export function readJson<T>(file: string, fallback: T): T {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8')) as T
  } catch {
    return fallback
  }
}

export function writeJson(file: string, value: unknown): void {
  ensureDir(path.dirname(file))
  const tmp = `${file}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2), 'utf8')
  fs.renameSync(tmp, file)
}

export function dirSize(p: string): number {
  let total = 0
  const walk = (target: string): void => {
    let entries: fs.Dirent[]
    try {
      entries = fs.readdirSync(target, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      const full = path.join(target, entry.name)
      try {
        if (entry.isDirectory()) walk(full)
        else if (entry.isFile()) total += fs.statSync(full).size
      } catch {
        /* ignore unreadable entries */
      }
    }
  }
  walk(p)
  return total
}

export function safeName(input: string): string {
  return input.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '').trim().slice(0, 80) || 'unnamed'
}

export function timestampName(prefix: string, ext: string): string {
  const now = new Date()
  const pad = (n: number): string => String(n).padStart(2, '0')
  return `${prefix}-${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}${ext}`
}
