import { contextBridge, ipcRenderer } from 'electron'
import { isAllowedIpcChannel } from '../shared/ipc-guard'

const allowedEvents = new Set([
  'progress',
  'launch:log',
  'launch:exit',
  'launch:status',
  'install:done',
  'bot:status',
  'update:state',
  'window:state'
])

contextBridge.exposeInMainWorld('launcher', {
  // Only channels deliberately exposed in src/shared/ipc-guard.ts may be
  // invoked; anything else is refused here and again in the main process.
  invoke: (channel: string, ...args: unknown[]): Promise<unknown> => {
    if (!isAllowedIpcChannel(channel)) {
      return Promise.reject(new Error(`IPC channel not allowed: ${String(channel)}`))
    }
    return ipcRenderer.invoke(channel, ...args)
  },
  on: (channel: string, listener: (payload: unknown) => void): (() => void) => {
    if (!allowedEvents.has(channel)) return () => undefined
    const wrapped = (_event: Electron.IpcRendererEvent, payload: unknown): void => listener(payload)
    ipcRenderer.on(channel, wrapped)
    return () => ipcRenderer.removeListener(channel, wrapped)
  },
  platform: process.platform,
  version: process.versions.electron
})
