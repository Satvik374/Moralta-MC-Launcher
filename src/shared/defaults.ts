import type { Settings } from './types'

export interface LauncherBridge {
  invoke: (channel: string, ...args: unknown[]) => Promise<unknown>
  on: (channel: string, listener: (payload: unknown) => void) => () => void
  platform: string
  version: string
}

declare global {
  interface Window {
    launcher: LauncherBridge
  }
}

export const defaultSettings: Settings = {
  theme: 'dark',
  accent: '#7AA2F7',
  background: 'aurora',
  music: false,
  animations: true,
  reduceTransparency: false,
  showSnapshots: false,
  ramMin: 1024,
  ramMax: 4096,
  javaArgs: '-XX:+UseG1GC -XX:+ParallelRefProcEnabled -XX:MaxGCPauseMillis=200 -XX:+UnlockExperimentalVMOptions -XX:+DisableExplicitGC -XX:G1NewSizePercent=30 -XX:G1MaxNewSizePercent=40 -XX:G1HeapRegionSize=8M -XX:G1ReservePercent=20',
  extraArgs: '',
  autoJava: true,
  autoDownloadJava: false,
  javaPath: '',
  closeOnLaunch: false,
  keepLauncherOpen: true,
  showConsole: false,
  downloadConcurrency: 16,
  autoBackup: true,
  backupIntervalHours: 12,
  maxBackups: 20,
  // Off by default: the pre-launch zip runs on the main process and makes the
  // window answer "Not Responding" while it works. Turn it on in Settings when
  // you want it, and keep it for small worlds.
  backupBeforeLaunch: false,
  microsoftClientId: '00000000402b5328',
  curseforgeKey: '',
  aiKey: '',
  aiBaseUrl: 'https://freebuff.com/api/v1/paid',
  aiModel: 'gpt-5',
  curseforgeEnabled: false,
  dashboardSections: ['hero', 'recent', 'news', 'servers', 'stats'],
  sidebarOrder: ['home', 'instances', 'browse', 'modpacks', 'worlds', 'servers', 'skins', 'accounts', 'performance', 'diagnostics', 'assistant', 'settings'],
  importOffered: false,
  autoUpdateCheck: true
}
