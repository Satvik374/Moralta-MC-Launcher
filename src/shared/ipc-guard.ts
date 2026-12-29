/**
 * Renderer trust-boundary rules shared by the preload bridge and the main
 * process. Pure functions only (no Electron/Node imports) so they can be
 * unit-tested outside the app.
 *
 * The renderer displays untrusted data (mod metadata, news, AI replies), so
 * it must never be able to reach an IPC channel that was not deliberately
 * exposed, and a page that is not the launcher's own UI must never be able
 * to invoke anything at all.
 */

/** Every IPC channel the preload bridge may invoke. Keep in sync with ipc.ts. */
export const IPC_CHANNELS: readonly string[] = [
  'accounts:addOffline',
  'accounts:devicePoll',
  'accounts:deviceStart',
  'accounts:list',
  'accounts:remove',
  'accounts:secret',
  'accounts:setActive',
  'ai:chat',
  'ai:chatDelete',
  'ai:chatGet',
  'ai:chatSave',
  'ai:chats',
  'ai:context',
  'ai:title',
  'app:chooseFile',
  'app:chooseFolder',
  'app:dataDir',
  'app:ensureDir',
  'app:openExternal',
  'app:openPath',
  'app:version',
  'bot:start',
  'bot:status',
  'bot:stop',
  'db:save',
  'diagnostics:analyzeLog',
  'diagnostics:clear',
  'diagnostics:crashes',
  'diagnostics:export',
  'import:detect',
  'import:run',
  'install:instance',
  'instances:create',
  'instances:delete',
  'instances:duplicate',
  'instances:installed',
  'instances:list',
  'instances:openFolder',
  'instances:state',
  'instances:update',
  'java:download',
  'java:list',
  'launch:preflight',
  'launch:start',
  'launch:status',
  'launch:stop',
  'logs:list',
  'logs:read',
  'modpacks:create',
  'modpacks:export',
  'modpacks:import',
  'modpacks:install',
  'modpacks:installed',
  'modpacks:search',
  'mods:backup',
  'mods:compat',
  'mods:delete',
  'mods:graph',
  'mods:install',
  'mods:installed',
  'mods:modBackups',
  'mods:profileApply',
  'mods:profileDelete',
  'mods:profileSave',
  'mods:profiles',
  'mods:project',
  'mods:restore',
  'mods:search',
  'mods:toggle',
  'mods:update',
  'mods:updates',
  'mods:versions',
  'news:list',
  'performance:apply',
  'performance:compare',
  'performance:profiles',
  'screenshots:delete',
  'screenshots:list',
  'screenshots:read',
  'servers:add',
  'servers:import',
  'servers:lan',
  'servers:list',
  'servers:ping',
  'servers:pingAll',
  'servers:remove',
  'servers:sync',
  'servers:update',
  'settings:get',
  'settings:update',
  'skins:applyAccount',
  'skins:applyLocal',
  'skins:browse',
  'skins:delete',
  'skins:importData',
  'skins:importFile',
  'skins:installBrowsed',
  'skins:list',
  'system:info',
  'system:stats',
  'updates:check',
  'updates:download',
  'updates:install',
  'updates:openRelease',
  'updates:state',
  'versions:list',
  'versions:loaders',
  'window:close',
  'window:isMaximized',
  'window:maximize',
  'window:minimize',
  'worlds:backup',
  'worlds:backupDelete',
  'worlds:backups',
  'worlds:delete',
  'worlds:duplicate',
  'worlds:export',
  'worlds:import',
  'worlds:list',
  'worlds:rename',
  'worlds:restore',
  'worlds:screenshot'
]

const IPC_CHANNEL_SET = new Set(IPC_CHANNELS)

export function isAllowedIpcChannel(channel: unknown): channel is string {
  return typeof channel === 'string' && IPC_CHANNEL_SET.has(channel)
}

/**
 * True when `url` is the launcher's own page: the built renderer
 * (…/renderer/index.html over file:) or the Vite dev server URL.
 */
export function isAppPageUrl(url: string, devUrl?: string): boolean {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return false
  }
  if (devUrl) {
    try {
      const dev = new URL(devUrl)
      if (parsed.origin === dev.origin) return true
    } catch {
      /* fall through to the file check */
    }
  }
  if (parsed.protocol !== 'file:') return false
  const pathname = decodeURIComponent(parsed.pathname).replace(/\\/g, '/')
  return pathname.endsWith('/renderer/index.html')
}

export type NavigationDecision = 'allow' | 'external' | 'block'

/**
 * Where a top-level navigation may go. The app page itself loads in-window;
 * ordinary web links open in the system browser; everything else
 * (file: targets elsewhere on disk, custom protocols, data:) is refused so
 * the window can never be steered onto a page that inherits the preload
 * bridge.
 */
export function navigationDecision(url: string, devUrl?: string): NavigationDecision {
  if (isAppPageUrl(url, devUrl)) return 'allow'
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return 'block'
  }
  if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return 'external'
  return 'block'
}
