import { BrowserWindow } from 'electron'

export function broadcast(channel: string, payload: unknown): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send(channel, payload)
  }
}

export function emitProgress(payload: {
  id: string
  label: string
  stage: string
  current: number
  total: number
  bytes?: number
  totalBytes?: number
  done?: boolean
  error?: string
}): void {
  broadcast('progress', payload)
}
