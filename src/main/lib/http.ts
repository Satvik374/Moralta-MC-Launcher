import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { ensureDir } from './paths'

const UA = 'Moralta/1.0.0 (Minecraft launcher)'

export async function fetchJson<T>(url: string, init?: RequestInit & { timeoutMs?: number }): Promise<T> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), init?.timeoutMs ?? 20000)
  try {
    const res = await fetch(url, {
      ...init,
      signal: controller.signal,
      headers: {
        'User-Agent': UA,
        Accept: 'application/json',
        ...(init?.headers as Record<string, string> | undefined)
      }
    })
    if (!res.ok) {
      const body = await res.text().catch(() => '')
      throw new Error(`HTTP ${res.status} for ${url}${body ? `: ${body.slice(0, 200)}` : ''}`)
    }
    return (await res.json()) as T
  } finally {
    clearTimeout(timeout)
  }
}

export async function fetchText(url: string, init?: RequestInit): Promise<string> {
  const res = await fetch(url, { ...init, headers: { 'User-Agent': UA, ...(init?.headers as Record<string, string>) } })
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`)
  return res.text()
}

export function sha1File(file: string): string {
  const hash = crypto.createHash('sha1')
  hash.update(fs.readFileSync(file))
  return hash.digest('hex')
}

export function sha512File(file: string): string {
  const hash = crypto.createHash('sha512')
  hash.update(fs.readFileSync(file))
  return hash.digest('hex')
}

export interface DownloadTask {
  url: string
  dest: string
  sha1?: string
  size?: number
  label?: string
}

export async function downloadFile(task: DownloadTask): Promise<void> {
  if (fs.existsSync(task.dest)) {
    if (task.sha1) {
      try {
        if (sha1File(task.dest) === task.sha1) return
      } catch {
        /* fall through and re-download */
      }
    } else {
      const stat = fs.statSync(task.dest)
      if (!task.size || stat.size === task.size) return
    }
  }
  ensureDir(path.dirname(task.dest))
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 120000)
  try {
    const res = await fetch(task.url, { signal: controller.signal, headers: { 'User-Agent': UA } })
    if (!res.ok) throw new Error(`Download failed (${res.status}) ${task.label ?? task.url}`)
    const buffer = Buffer.from(await res.arrayBuffer())
    if (task.sha1) {
      const actual = crypto.createHash('sha1').update(buffer).digest('hex')
      if (actual !== task.sha1) throw new Error(`Hash mismatch for ${path.basename(task.dest)}`)
    }
    const tmp = `${task.dest}.part`
    fs.writeFileSync(tmp, buffer)
    fs.renameSync(tmp, task.dest)
  } finally {
    clearTimeout(timeout)
  }
}

/** Runs tasks with bounded concurrency and reports progress. */
export async function runPool<T>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<void>,
  onProgress?: (done: number, total: number) => void
): Promise<void> {
  let index = 0
  let done = 0
  const total = items.length
  const workers = Array.from({ length: Math.max(1, Math.min(concurrency, total)) }, async () => {
    while (index < total) {
      const current = index++
      await worker(items[current], current)
      done += 1
      onProgress?.(done, total)
    }
  })
  await Promise.all(workers)
}
