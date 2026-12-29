import { BrowserWindow, app, dialog, ipcMain, shell } from 'electron'
import path from 'node:path'
import fs from 'node:fs'
import { dirs, ensureDir } from './lib/paths'
import { isAllowedIpcChannel, isAppPageUrl } from '../shared/ipc-guard'
import {
  accountSecrets,
  addServer,
  clearCrashes,
  getActiveAccountRecord,
  getInstance,
  getSettings,
  listAccounts,
  listCrashes,
  listInstances,
  listServers,
  loadDb,
  removeAccount,
  removeServer,
  saveDb,
  setActiveAccount,
  updateServer,
  updateSettings,
  upsertAccount
} from './lib/store'
import {
  createInstance,
  deleteInstance,
  duplicateInstance,
  forgetInstanceSize,
  instanceState,
  instances,
  patchInstance
} from './lib/instances'
import { listMcVersions } from './lib/mojang'
import { detectJavaRuntimes, downloadJavaRuntime } from './lib/java'
import { ensureInstanceReady, listLoaderVersions, versionIsInstalled } from './lib/installer'
import { launchInstance, preflight, stopInstance } from './lib/launch-service'
import { launchStatus, normalizeOfflineName, offlineUuid, startDeviceCode, completeDeviceSignIn } from './lib/auth'
import {
  applyModProfile,
  backupMods,
  checkModUpdates,
  compatibilityReport,
  deleteMod,
  deleteModProfile,
  dependencyGraph,
  getModProfiles,
  getProject,
  installProject,
  listInstalledMods,
  listModBackups,
  listModVersions,
  restoreMods,
  saveModProfile,
  searchProjects,
  setModEnabled,
  updateMod
} from './lib/mods'
import {
  createModpack,
  exportModpack,
  featuredModpacks,
  importModpackFile,
  installModpackFromModrinth,
  installedModpacks
} from './lib/modpacks'
import {
  allBackups,
  backupWorld,
  deleteBackup,
  deleteWorld,
  duplicateWorld,
  exportWorld,
  importWorld,
  listWorlds,
  renameWorld,
  restoreWorld,
  worldScreenshot
} from './lib/worlds'
import { discoverLanServers, pingMany, pingServer, readServersDat, writeServersDat } from './lib/servers'
import { analyzeLogFile, exportDiagnostics } from './lib/crash'
import { assistantContext, chat, suggestChatTitle } from './lib/ai'
import { deleteChat, getChat, listChats, saveChat } from './lib/chats'
import {
  applySkinLocally,
  applySkinToAccount,
  browseSkins,
  deleteSkin,
  getSkins,
  importSkinFromBase64,
  importSkinFromFile,
  installBrowsedSkin
} from './lib/skins'
import { listLogs, readLog } from './lib/logs'
import { deleteScreenshot, listScreenshots, readScreenshot } from './lib/screenshots'
import { botStatus, startBot, stopBot } from './lib/bot-viewer'
import { detectLaunchers, runImport } from './lib/imports'
import { fetchNews } from './lib/news'
import { checkForUpdates, downloadUpdate, installUpdate, openReleasePage, updateState } from './lib/updater'
import { systemInfo, systemStats } from './lib/system'
import { applyProfile, compareProfiles, profiles } from './lib/performance'
import type {
  AiMessage,
  BotConnectInput,
  SearchParams
} from '@shared/types'

function requireInstance(id: string) {
  const instance = getInstance(id)
  if (!instance) throw new Error('Instance not found.')
  return instance
}

function handle<T>(channel: string, fn: (...args: never[]) => T | Promise<T>): void {
  // Fail loudly at startup if a handler is registered without also being
  // added to the preload allowlist (src/shared/ipc-guard.ts).
  if (!isAllowedIpcChannel(channel)) {
    throw new Error(`IPC channel ${channel} is not in the preload allowlist (src/shared/ipc-guard.ts).`)
  }
  ipcMain.handle(channel, async (event, ...args) => {
    // Only the launcher's own page may invoke handlers. A frame showing
    // anything else (remote content, another file) gets nothing, even if
    // it somehow obtained the preload bridge.
    const senderUrl = event.senderFrame?.url ?? ''
    if (!isAppPageUrl(senderUrl, process.env['ELECTRON_RENDERER_URL'])) {
      throw new Error('IPC call from an untrusted page refused.')
    }
    return fn(...(args as never[]))
  })
}

/** True when `target` resolves to a location inside `root` (or root itself). */
function isWithinDir(target: string, root: string): boolean {
  const resolvedTarget = path.resolve(target)
  const resolvedRoot = path.resolve(root)
  return resolvedTarget === resolvedRoot || resolvedTarget.startsWith(resolvedRoot + path.sep)
}

/**
 * Log reading is limited to the launcher data folder and instance folders —
 * the places listLogs() reports. Without this, logs:read and
 * diagnostics:analyzeLog were arbitrary-file reads for the renderer.
 */
function requireReadableLogFile(file: string): string {
  const target = String(file)
  let real: string
  try {
    real = fs.realpathSync(target)
    if (!fs.statSync(real).isFile()) throw new Error('not a file')
  } catch {
    throw new Error('Log file not found.')
  }
  const roots = [dirs.root(), ...listInstances().map((instance) => instance.path)]
  if (!roots.some((root) => isWithinDir(real, root))) {
    throw new Error('Refusing to read a log file outside the launcher and instance folders.')
  }
  return real
}

export function registerIpc(): void {
  /* ---------------- settings ---------------- */
  handle('settings:get', () => getSettings())
  handle('settings:update', (patch) => updateSettings(patch as never))

  /* ---------------- system ---------------- */
  handle('system:info', () => systemInfo())
  handle('system:stats', () => systemStats())
  handle('java:list', () => detectJavaRuntimes(true))
  handle('java:download', (major) => downloadJavaRuntime(major as number, () => undefined))
  handle('news:list', () => fetchNews())

  /* ---------------- versions ---------------- */
  handle('versions:list', async () => {
    const settings = getSettings()
    return listMcVersions(settings.showSnapshots)
  })
  handle('versions:loaders', (loader, mcVersion) => listLoaderVersions(loader as never, mcVersion as string))

  /* ---------------- instances ---------------- */
  handle('instances:list', () => instances())
  handle('instances:create', (input) => createInstance(input as never))
  handle('instances:update', (id, patch) => patchInstance(id as string, patch as never))
  handle('instances:delete', (id, deleteFiles) => {
    forgetInstanceSize(id as string)
    return deleteInstance(id as string, Boolean(deleteFiles))
  })
  handle('instances:duplicate', (id) => duplicateInstance(id as string))
  handle('instances:state', (id) => instanceState(requireInstance(id as string)))
  handle('instances:openFolder', async (id) => {
    const instance = requireInstance(id as string)
    await shell.openPath(instance.path)
  })
  handle('instances:installed', (id) => versionIsInstalled(requireInstance(id as string)))
  handle('install:instance', async (id) => {
    const instance = requireInstance(id as string)
    const settings = getSettings()
    const java = await detectJavaRuntimes(true)
    const javaPath = java[0]?.path ?? 'java'
    await ensureInstanceReady(instance, settings, javaPath, () => undefined)
    patchInstance(instance.id, { installed: true, installedAt: Date.now() })
    forgetInstanceSize(instance.id)
    return true
  })

  /* ---------------- launch ---------------- */
  handle('launch:start', async (id, server) => {
    const status = await launchInstance(id as string, server as string | undefined)
    return status
  })
  handle('launch:stop', async () => stopInstance())
  handle('launch:status', () => launchStatus())
  handle('launch:preflight', (id) => preflight(id as string))

  /* ---------------- accounts ---------------- */
  handle('accounts:list', () => listAccounts())
  handle('accounts:addOffline', (name) => {
    const trimmed = normalizeOfflineName(name as string)
    const account = {
      id: `offline-${trimmed.toLowerCase()}`,
      type: 'offline' as const,
      name: trimmed,
      uuid: offlineUuid(trimmed),
      createdAt: Date.now()
    }
    const existing = loadDb().accounts.find((a) => a.id === account.id)
    if (existing) {
      setActiveAccount(existing.id)
      return listAccounts()
    }
    upsertAccount(account)
    setActiveAccount(account.id)
    return listAccounts()
  })
  const deviceSessions = new Map<string, { clientId: string; deviceCode: string; interval: number }>()
  handle('accounts:deviceStart', async () => {
    const settings = getSettings()
    const code = await startDeviceCode(settings.microsoftClientId)
    deviceSessions.set(code.userCode, {
      clientId: settings.microsoftClientId,
      deviceCode: code.deviceCode,
      interval: code.interval
    })
    return code
  })
  handle('accounts:devicePoll', async (userCode) => {
    const session = deviceSessions.get(String(userCode))
    if (!session) return { status: 'error', error: 'Sign-in session not found. Start again.' }
    try {
      const result = await completeDeviceSignIn(session.clientId, session.deviceCode, session.interval)
      if (result.pending) return { status: 'pending' }
      deviceSessions.delete(String(userCode))
      upsertAccount({ ...result.account, active: true })
      setActiveAccount(result.account.id)
      const { refreshToken: _r, accessToken: _a, ...account } = result.account
      return { status: 'success', account }
    } catch (error) {
      deviceSessions.delete(String(userCode))
      return { status: 'error', error: (error as Error).message }
    }
  })
  handle('accounts:remove', (id) => {
    removeAccount(id as string)
    return listAccounts()
  })
  handle('accounts:setActive', (id) => {
    setActiveAccount(id as string)
    return listAccounts()
  })
  handle('accounts:secret', (id) => {
    const account = accountSecrets(id as string)
    return { hasToken: Boolean(account.accessToken) }
  })

  /* ---------------- mods ---------------- */
  handle('mods:search', (params) => searchProjects(params as SearchParams))
  handle('mods:project', (id) => getProject(id as string))
  handle('mods:versions', (id, gameVersion, loader, projectType) =>
    listModVersions(id as string, gameVersion as string, loader as string, projectType as string)
  )
  handle('mods:install', (request) => installProject(request as never))
  handle('mods:installed', (instanceId) => listInstalledMods(instanceId as string))
  handle('mods:toggle', (instanceId, fileName, enabled) =>
    setModEnabled(instanceId as string, fileName as string, Boolean(enabled))
  )
  handle('mods:delete', (instanceId, fileName) => deleteMod(instanceId as string, fileName as string))
  handle('mods:updates', (instanceId) => checkModUpdates(instanceId as string))
  handle('mods:update', (instanceId, fileName) => updateMod(instanceId as string, fileName as string))
  handle('mods:graph', (instanceId) => dependencyGraph(instanceId as string))
  handle('mods:compat', (instanceId) => compatibilityReport(instanceId as string))
  handle('mods:profiles', (instanceId) => getModProfiles(instanceId as string))
  handle('mods:profileSave', (instanceId, name) => saveModProfile(instanceId as string, name as string))
  handle('mods:profileApply', (profileId) => applyModProfile(profileId as string))
  handle('mods:profileDelete', (profileId) => deleteModProfile(profileId as string))
  handle('mods:backup', (instanceId) => backupMods(instanceId as string))
  handle('mods:modBackups', (instanceId) => listModBackups(instanceId as string))
  handle('mods:restore', (instanceId, backupId) => restoreMods(instanceId as string, backupId as string))

  /* ---------------- modpacks ---------------- */
  handle('modpacks:search', (params) => featuredModpacks(params as SearchParams))
  handle('modpacks:install', (projectId, versionId) =>
    installModpackFromModrinth(projectId as string, versionId as string | undefined)
  )
  handle('modpacks:import', (file) => importModpackFile(file as string))
  handle('modpacks:export', (instanceId, destination) =>
    exportModpack(instanceId as string, destination as string | undefined)
  )
  handle('modpacks:installed', () => installedModpacks())
  handle('modpacks:create', (input) => createModpack(input as never))

  /* ---------------- worlds ---------------- */
  handle('worlds:list', (instanceId) => listWorlds(requireInstance(instanceId as string)))
  handle('worlds:backup', (instanceId, folder) => {
    const instance = requireInstance(instanceId as string)
    return backupWorld(instance, folder as string | undefined)
  })
  handle('worlds:restore', (instanceId, backupId) => {
    restoreWorld(requireInstance(instanceId as string), backupId as string)
    return true
  })
  handle('worlds:delete', (instanceId, folder) => deleteWorld(requireInstance(instanceId as string), folder as string))
  handle('worlds:rename', (instanceId, folder, name) =>
    renameWorld(requireInstance(instanceId as string), folder as string, name as string)
  )
  handle('worlds:duplicate', (instanceId, folder) =>
    duplicateWorld(requireInstance(instanceId as string), folder as string)
  )
  handle('worlds:export', async (instanceId, folder) => {
    const instance = requireInstance(instanceId as string)
    const result = await dialog.showSaveDialog({ defaultPath: `${folder}.zip`, filters: [{ name: 'World archive', extensions: ['zip'] }] })
    if (result.canceled || !result.filePath) return null
    return exportWorld(instance, folder as string, result.filePath)
  })
  handle('worlds:import', async (instanceId) => {
    const instance = requireInstance(instanceId as string)
    const result = await dialog.showOpenDialog({ properties: ['openFile'], filters: [{ name: 'World', extensions: ['zip'] }] })
    if (result.canceled || !result.filePaths[0]) return null
    return importWorld(instance, result.filePaths[0])
  })
  handle('worlds:backups', () => allBackups())
  handle('worlds:backupDelete', (id) => deleteBackup(id as string))
  handle('worlds:screenshot', (instanceId, folder) =>
    worldScreenshot(requireInstance(instanceId as string), folder as string)
  )

  /* ---------------- servers ---------------- */
  handle('servers:list', () => listServers())
  handle('servers:add', (entry) => addServer(entry as never))
  handle('servers:update', (id, patch) => updateServer(id as string, patch as never))
  handle('servers:remove', (id) => removeServer(id as string))
  handle('servers:ping', (address) => pingServer(address as string))
  handle('servers:pingAll', (list) => pingMany(list as never))
  handle('servers:lan', () => discoverLanServers())
  handle('servers:import', (instanceId) => {
    const imported = readServersDat(instanceId as string)
    for (const entry of imported) addServer({ ...entry, source: 'import' })
    return listServers()
  })
  handle('servers:sync', (instanceId) => {
    writeServersDat(instanceId as string, listServers().filter((s) => s.favorite))
    return true
  })

  /* ---------------- importing other launchers ---------------- */
  handle('import:detect', () => detectLaunchers())
  handle('import:run', (launcherId) => runImport(launcherId as string))

  /* ---------------- bot viewer ---------------- */
  handle('bot:start', (input) => startBot(input as BotConnectInput))
  handle('bot:stop', () => stopBot())
  handle('bot:status', () => botStatus())

  /* ---------------- performance ---------------- */
  handle('performance:profiles', () => profiles())
  handle('performance:apply', (instanceId, profileId) => applyProfile(instanceId as string, profileId as string))
  handle('performance:compare', (instanceId) => compareProfiles(instanceId as string | undefined))

  /* ---------------- diagnostics ---------------- */
  handle('diagnostics:crashes', () => listCrashes())
  handle('diagnostics:clear', () => clearCrashes())
  handle('diagnostics:analyzeLog', (file, instanceId) =>
    analyzeLogFile(requireReadableLogFile(file as string), instanceId as string | undefined)
  )
  handle('diagnostics:export', async (instanceId) => {
    const file = exportDiagnostics(instanceId as string)
    await shell.showItemInFolder(file)
    return file
  })
  handle('screenshots:list', (instanceId) => listScreenshots(requireInstance(instanceId as string)))
  handle('screenshots:read', (instanceId, file) =>
    readScreenshot(requireInstance(instanceId as string), file as string)
  )
  handle('screenshots:delete', (instanceId, file) =>
    deleteScreenshot(requireInstance(instanceId as string), file as string)
  )

  handle('logs:list', (instanceId) => listLogs(instanceId as string))
  handle('logs:read', (file) => readLog(requireReadableLogFile(file as string)))

  /* ---------------- ai ---------------- */
  handle('ai:chat', (messages, context) => chat(messages as AiMessage[], context as never))
  handle('ai:context', (instanceId) => assistantContext(instanceId as string | undefined))
  handle('ai:chats', () => listChats())
  handle('ai:chatGet', (id) => getChat(id as string))
  handle('ai:chatSave', (chat) => saveChat(chat as never))
  handle('ai:chatDelete', (id) => deleteChat(id as string))
  handle('ai:title', (messages) => suggestChatTitle(messages as AiMessage[]))

  /* ---------------- skins ---------------- */
  handle('skins:list', () => getSkins())
  handle('skins:browse', (params) => browseSkins((params ?? {}) as never))
  handle('skins:installBrowsed', (hit) => installBrowsedSkin(hit as never))
  handle('skins:importFile', async (model, name) => {
    const result = await dialog.showOpenDialog({
      properties: ['openFile'],
      filters: [{ name: 'Minecraft skin', extensions: ['png'] }]
    })
    if (result.canceled || !result.filePaths[0]) return null
    const entry = importSkinFromFile(result.filePaths[0], (name as string) || path.basename(result.filePaths[0], '.png'), (model as 'classic') ?? 'classic')
    return { ...entry, dataUrl: `data:image/png;base64,${fs.readFileSync(entry.file).toString('base64')}` }
  })
  handle('skins:importData', (data, name, model) => {
    const entry = importSkinFromBase64(data as string, name as string, (model as 'classic') ?? 'classic')
    return { ...entry, dataUrl: `data:image/png;base64,${fs.readFileSync(entry.file).toString('base64')}` }
  })
  handle('skins:delete', (id) => {
    deleteSkin(id as string)
    return getSkins()
  })
  handle('skins:applyAccount', (id) => applySkinToAccount(id as string))
  handle('skins:applyLocal', (instanceId, skinId) => {
    const account = getActiveAccountRecord()
    const uuid = account?.uuid ?? offlineUuid('Player')
    return applySkinLocally(instanceId as string, skinId as string, uuid)
  })

  /* ---------------- app / window ---------------- */
  handle('app:openExternal', async (url) => {
    const parsed = new URL(String(url))
    if (!['https:', 'http:'].includes(parsed.protocol)) throw new Error('Only web links can be opened.')
    await shell.openExternal(parsed.toString())
  })
  handle('app:openPath', async (target) => {
    // Folders only: shell.openPath on a file launches it, which would turn
    // this convenience channel into arbitrary program execution.
    const resolved = path.resolve(String(target))
    let isDirectory = false
    try {
      isDirectory = fs.statSync(resolved).isDirectory()
    } catch {
      /* missing path: refused below */
    }
    if (!isDirectory) throw new Error('Only existing folders can be opened.')
    await shell.openPath(resolved)
  })
  handle('app:chooseFile', async (filters) => {
    const result = await dialog.showOpenDialog({
      properties: ['openFile'],
      filters: filters as Electron.FileFilter[] | undefined
    })
    return result.canceled ? null : result.filePaths[0]
  })
  handle('app:chooseFolder', async () => {
    const result = await dialog.showOpenDialog({ properties: ['openDirectory', 'createDirectory'] })
    return result.canceled ? null : result.filePaths[0]
  })
  handle('app:dataDir', () => dirs.root())
  handle('app:ensureDir', (target) => {
    const resolved = path.resolve(String(target))
    if (!isWithinDir(resolved, dirs.root())) {
      throw new Error('Refusing to create a folder outside the launcher data folder.')
    }
    ensureDir(resolved)
    return true
  })
  handle('app:version', () => app.getVersion())

  /* ---------------- launcher updates ---------------- */
  handle('updates:state', () => updateState())
  handle('updates:check', () => checkForUpdates())
  handle('updates:download', () => downloadUpdate())
  handle('updates:install', () => installUpdate())
  handle('updates:openRelease', () => openReleasePage())
  handle('window:minimize', () => {
    BrowserWindow.getFocusedWindow()?.minimize()
  })
  handle('window:maximize', () => {
    const win = BrowserWindow.getFocusedWindow()
    if (!win) return
    if (win.isMaximized()) win.unmaximize()
    else win.maximize()
  })
  handle('window:isMaximized', () => {
    const win = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0]
    return win ? win.isMaximized() : false
  })
  handle('window:close', () => {
    BrowserWindow.getFocusedWindow()?.close()
  })
  handle('db:save', () => {
    saveDb()
    return true
  })
}
