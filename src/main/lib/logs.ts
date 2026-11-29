import fs from 'node:fs'
import path from 'node:path'
import { dirs } from './paths'
import { getInstance } from './store'
import type { LogFile } from '@shared/types'

export function listLogs(instanceId: string): LogFile[] {
  const instance = getInstance(instanceId)
  const files: LogFile[] = []
  const add = (file: string): void => {
    try {
      const stat = fs.statSync(file)
      if (!stat.isFile()) return
      files.push({ name: path.basename(file), path: file, sizeBytes: stat.size, modified: stat.mtimeMs })
    } catch {
      /* ignore */
    }
  }
  if (instance) {
    for (const folder of ['logs', 'crash-reports']) {
      const dir = path.join(instance.path, folder)
      if (!fs.existsSync(dir)) continue
      for (const file of fs.readdirSync(dir)) add(path.join(dir, file))
    }
  }
  const launchDir = path.join(dirs.logs(), instanceId)
  if (fs.existsSync(launchDir)) {
    for (const file of fs.readdirSync(launchDir)) add(path.join(launchDir, file))
  }
  return files.sort((a, b) => b.modified - a.modified).slice(0, 100)
}

export function readLog(file: string, maxBytes = 400_000): string {
  if (!fs.existsSync(file)) throw new Error('Log file not found.')
  const stat = fs.statSync(file)
  const start = Math.max(0, stat.size - maxBytes)
  const fd = fs.openSync(file, 'r')
  const buffer = Buffer.alloc(stat.size - start)
  fs.readSync(fd, buffer, 0, buffer.length, start)
  fs.closeSync(fd)
  return buffer.toString('utf8')
}
