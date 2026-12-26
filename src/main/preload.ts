import { contextBridge, ipcRenderer } from 'electron'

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
  invoke: (channel: string, ...args: unknown[]): Promise<unknown> => ipcRenderer.invoke(channel, ...args),
  on: (channel: string, listener: (payload: unknown) => void): (() => void) => {
    if (!allowedEvents.has(channel)) return () => undefined
    const wrapped = (_event: Electron.IpcRendererEvent, payload: unknown): void => listener(payload)
    ipcRenderer.on(channel, wrapped)
    return () => ipcRenderer.removeListener(channel, wrapped)
  },
  platform: process.platform,
  version: process.versions.electron
})
