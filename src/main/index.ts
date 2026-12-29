import { app, BrowserWindow, shell } from 'electron'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { registerIpc } from './ipc'
import { ensureDataDirs, getSettings, listInstances, updateInstance } from './lib/store'
import { backupWorld } from './lib/worlds'
import { broadcast } from './lib/bus'
import { launchStatus, launchesNow } from './lib/auth'
import { startUpdateChecks } from './lib/updater'
import { navigationDecision } from '../shared/ipc-guard'

let mainWindow: BrowserWindow | null = null
let backupTimer: NodeJS.Timeout | null = null

function createWindow(): void {
  const iconPath = path.join(__dirname, '../../build/icon.png')
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1080,
    minHeight: 680,
    show: false,
    frame: false,
    backgroundColor: '#07080f',
    icon: existsSync(iconPath) ? iconPath : undefined,
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'hidden',
    trafficLightPosition: { x: 18, y: 20 },
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      // The preload bridge only needs Electron's contextBridge/ipcRenderer,
      // so the renderer runs sandboxed: no Node access even if untrusted
      // content (mod metadata, news, AI replies) finds a rendering bug.
      sandbox: true,
      spellcheck: false,
      // Chromium stops requestAnimationFrame for occluded windows, which leaves
      // the bot viewer's WebGL canvas frozen black whenever the launcher is
      // behind another window. Keep the render loop alive.
      backgroundThrottling: false
    }
  })

  mainWindow.once('ready-to-show', () => mainWindow?.show())

  // Tell the titlebar when the window is maximized so its button can read "Restore".
  mainWindow.on('maximize', () => mainWindow?.webContents.send('window:state', true))
  mainWindow.on('unmaximize', () => mainWindow?.webContents.send('window:state', false))

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) void shell.openExternal(url)
    return { action: 'deny' }
  })

  // The window must only ever show the launcher's own page. Without this, a
  // navigation to a remote page (or another file on disk) would inherit the
  // preload bridge and with it every IPC channel. Web links go to the
  // system browser instead; anything else is refused.
  mainWindow.webContents.on('will-navigate', (event, url) => {
    const decision = navigationDecision(url, process.env['ELECTRON_RENDERER_URL'])
    if (decision === 'allow') return
    event.preventDefault()
    if (decision === 'external') void shell.openExternal(url)
  })
  mainWindow.webContents.on('will-attach-webview', (event) => {
    event.preventDefault()
  })

  if (process.env['ELECTRON_RENDERER_URL']) {
    void mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    void mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'))
  }

  mainWindow.on('closed', () => {
    mainWindow = null
  })
}

function startBackupScheduler(): void {
  if (backupTimer) clearInterval(backupTimer)
  backupTimer = setInterval(() => {
    const settings = getSettings()
    if (!settings.autoBackup) return
    if (launchStatus().running) return
    for (const instance of listInstances()) {
      if (!instance.installed) continue
      try {
        const created = backupWorld(instance, undefined, 'scheduled')
        if (created.length) {
          broadcast('launch:status', { event: 'backup', instanceId: instance.id, count: created.length })
        }
      } catch {
        /* disk or permission issue, keep the scheduler alive */
      }
    }
  }, Math.max(1, getSettings().backupIntervalHours) * 60 * 60 * 1000)
}

app.whenReady().then(() => {
  ensureDataDirs()
  registerIpc()
  createWindow()
  startBackupScheduler()
  startUpdateChecks()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

app.on('before-quit', () => {
  if (backupTimer) clearInterval(backupTimer)
  const running = launchesNow()
  for (const entry of running) {
    const instance = listInstances().find((i) => i.id === entry.instanceId)
    if (instance) {
      updateInstance(instance.id, { lastPlayed: Date.now() })
    }
  }
})

// Prevent a second launcher instance from fighting over the same files.
const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.focus()
    }
  })
}
