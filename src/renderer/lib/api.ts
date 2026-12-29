import type {
  Account,
  AiAction,
  AiContext,
  AiChat,
  AiChatSummary,
  AiMessage,
  AiReply,
  AuthDeviceCode,
  AuthPollResult,
  BackupInfo,
  BotConnectInput,
  BotStatus,
  CompatibilityReport,
  CreateInstanceInput,
  CrashEntry,
  DependencyNode,
  DetectedLauncher,
  ImportResult,
  DownloadProgress,
  InstallRequest,
  InstallResult,
  Instance,
  InstalledMod,
  ModProfile,
  InstalledModpack,
  JavaRuntime,
  LaunchStatus,
  McVersion,
  ModpackManifestEntry,
  ModVersion,
  NewsItem,
  PerformanceProfile,
  ProjectDetail,
  SearchHit,
  SearchParams,
  ServerEntry,
  ServerPing,
  Settings,
  SettingsPatch,
  SkinBrowsePage,
  SkinBrowseParams,
  SkinEntry,
  SystemInfo,
  SystemStats,
  UpdateState,
  WorldInfo,
  LogFile,
  ScreenshotList
} from '@shared/types'

const call = <T>(channel: string, ...args: unknown[]): Promise<T> =>
  window.launcher.invoke(channel, ...args) as Promise<T>

export interface StateReport {
  installed: boolean
  sizeBytes: number
  mods: number
  worlds: number
}

export interface SearchPage<T> {
  hits: T[]
  total: number
  /** Set when a marketplace (CurseForge) was skipped and another source was used. */
  warning?: string
}

export interface PreflightReport {
  java: { path: string; major: number; matches: boolean }
  installed: boolean
  account?: { name: string; type: string }
  warnings: string[]
  ready: boolean
}

export const api = {
  settings: {
    get: () => call<Settings>('settings:get'),
    update: (patch: SettingsPatch) => call<Settings>('settings:update', patch)
  },
  system: {
    info: () => call<SystemInfo>('system:info'),
    stats: () => call<SystemStats>('system:stats')
  },
  java: {
    list: () => call<JavaRuntime[]>('java:list'),
    download: (major: number) => call<JavaRuntime>('java:download', major)
  },
  versions: {
    list: () => call<McVersion[]>('versions:list'),
    loaders: (loader: string, mcVersion: string) =>
      call<{ version: string; label: string; stable: boolean }[]>('versions:loaders', loader, mcVersion)
  },
  instances: {
    list: () => call<Instance[]>('instances:list'),
    create: (input: CreateInstanceInput) => call<Instance>('instances:create', input),
    update: (id: string, patch: Partial<Instance>) => call<Instance>('instances:update', id, patch),
    remove: (id: string, deleteFiles: boolean) => call<void>('instances:delete', id, deleteFiles),
    duplicate: (id: string) => call<Instance>('instances:duplicate', id),
    state: (id: string) => call<StateReport>('instances:state', id),
    openFolder: (id: string) => call<void>('instances:openFolder', id),
    installed: (id: string) => call<boolean>('instances:installed', id),
    install: (id: string) => call<boolean>('install:instance', id)
  },
  launch: {
    start: (id: string, server?: string) => call<LaunchStatus>('launch:start', id, server),
    stop: () => call<void>('launch:stop'),
    status: () => call<LaunchStatus>('launch:status'),
    preflight: (id: string) => call<PreflightReport>('launch:preflight', id)
  },
  accounts: {
    list: () => call<Account[]>('accounts:list'),
    addOffline: (name: string) => call<Account[]>('accounts:addOffline', name),
    deviceStart: () => call<AuthDeviceCode>('accounts:deviceStart'),
    devicePoll: (userCode: string) => call<AuthPollResult>('accounts:devicePoll', userCode),
    remove: (id: string) => call<Account[]>('accounts:remove', id),
    setActive: (id: string) => call<Account[]>('accounts:setActive', id)
  },
  mods: {
    search: (params: SearchParams) => call<SearchPage<SearchHit>>('mods:search', params),
    project: (id: string) => call<ProjectDetail>('mods:project', id),
    versions: (id: string, gameVersion?: string, loader?: string, projectType?: string) =>
      call<ModVersion[]>('mods:versions', id, gameVersion, loader, projectType),
    install: (request: InstallRequest) => call<InstallResult>('mods:install', request),
    installed: (instanceId: string) => call<InstalledMod[]>('mods:installed', instanceId),
    toggle: (instanceId: string, fileName: string, enabled: boolean) =>
      call<string>('mods:toggle', instanceId, fileName, enabled),
    remove: (instanceId: string, fileName: string) => call<void>('mods:delete', instanceId, fileName),
    updates: (instanceId: string) => call<InstalledMod[]>('mods:updates', instanceId),
    update: (instanceId: string, fileName: string) => call<void>('mods:update', instanceId, fileName),
    graph: (instanceId: string) => call<DependencyNode[]>('mods:graph', instanceId),
    compat: (instanceId: string) => call<CompatibilityReport>('mods:compat', instanceId),
    profiles: (instanceId: string) => call<ModProfile[]>('mods:profiles', instanceId),
    saveProfile: (instanceId: string, name: string) => call<ModProfile>('mods:profileSave', instanceId, name),
    applyProfile: (profileId: string) => call<number>('mods:profileApply', profileId),
    deleteProfile: (profileId: string) => call<void>('mods:profileDelete', profileId),
    backup: (instanceId: string) => call<BackupInfo>('mods:backup', instanceId),
    modBackups: (instanceId: string) => call<BackupInfo[]>('mods:modBackups', instanceId),
    restore: (instanceId: string, backupId: string) => call<void>('mods:restore', instanceId, backupId)
  },
  modpacks: {
    search: (params: SearchParams) => call<SearchPage<ModpackManifestEntry>>('modpacks:search', params),
    install: (projectId: string, versionId?: string) => call<Instance>('modpacks:install', projectId, versionId),
    import: (file: string) => call<Instance>('modpacks:import', file),
    export: (instanceId: string, destination?: string) =>
      call<string>('modpacks:export', instanceId, destination),
    installed: () => call<InstalledModpack[]>('modpacks:installed'),
    create: (input: Record<string, unknown>) => call<{ instanceId: string; manifestPath: string }>('modpacks:create', input)
  },
  worlds: {
    list: (instanceId: string) => call<WorldInfo[]>('worlds:list', instanceId),
    backup: (instanceId: string, folder?: string) => call<BackupInfo[]>('worlds:backup', instanceId, folder),
    restore: (instanceId: string, backupId: string) => call<boolean>('worlds:restore', instanceId, backupId),
    remove: (instanceId: string, folder: string) => call<void>('worlds:delete', instanceId, folder),
    rename: (instanceId: string, folder: string, name: string) =>
      call<void>('worlds:rename', instanceId, folder, name),
    duplicate: (instanceId: string, folder: string) => call<string>('worlds:duplicate', instanceId, folder),
    export: (instanceId: string, folder: string) => call<string | null>('worlds:export', instanceId, folder),
    import: (instanceId: string) => call<string | null>('worlds:import', instanceId),
    backups: () => call<BackupInfo[]>('worlds:backups'),
    deleteBackup: (id: string) => call<void>('worlds:backupDelete', id),
    screenshot: (instanceId: string, folder: string) => call<string | null>('worlds:screenshot', instanceId, folder)
  },
  servers: {
    list: () => call<ServerEntry[]>('servers:list'),
    add: (entry: Partial<ServerEntry>) => call<ServerEntry>('servers:add', entry),
    update: (id: string, patch: Partial<ServerEntry>) => call<ServerEntry>('servers:update', id, patch),
    remove: (id: string) => call<void>('servers:remove', id),
    ping: (address: string) => call<ServerPing>('servers:ping', address),
    pingAll: (list: ServerEntry[]) => call<Record<string, ServerPing>>('servers:pingAll', list),
    lan: () => call<{ motd: string; address: string }[]>('servers:lan'),
    import: (instanceId: string) => call<ServerEntry[]>('servers:import', instanceId),
    sync: (instanceId: string) => call<boolean>('servers:sync', instanceId)
  },
  imports: {
    detect: () => call<DetectedLauncher[]>('import:detect'),
    run: (launcherId: string) => call<ImportResult>('import:run', launcherId)
  },
  bot: {
    start: (input: BotConnectInput) => call<BotStatus>('bot:start', input),
    stop: () => call<BotStatus>('bot:stop'),
    status: () => call<BotStatus>('bot:status')
  },
  performance: {
    profiles: () => call<PerformanceProfile[]>('performance:profiles'),
    apply: (instanceId: string, profileId: string) =>
      call<{ installed: string[]; warnings: string[] }>('performance:apply', instanceId, profileId),
    compare: (instanceId?: string) =>
      call<{ id: string; name: string; score: number; estimatedFpsGain: number; ram: number; estimated: boolean }[]>(
        'performance:compare',
        instanceId
      )
  },
  diagnostics: {
    crashes: () => call<CrashEntry[]>('diagnostics:crashes'),
    clear: () => call<void>('diagnostics:clear'),
    analyzeLog: (file: string, instanceId?: string) => call<CrashEntry>('diagnostics:analyzeLog', file, instanceId),
    export: (instanceId: string) => call<string>('diagnostics:export', instanceId)
  },
  screenshots: {
    list: (instanceId: string) => call<ScreenshotList>('screenshots:list', instanceId),
    read: (instanceId: string, file: string) => call<string>('screenshots:read', instanceId, file),
    remove: (instanceId: string, file: string) => call<void>('screenshots:delete', instanceId, file)
  },
  logs: {
    list: (instanceId: string) => call<LogFile[]>('logs:list', instanceId),
    read: (file: string) => call<string>('logs:read', file)
  },
  ai: {
    chat: (messages: AiMessage[], context?: AiContext) => call<AiReply>('ai:chat', messages, context),
    context: (instanceId?: string) => call<AiContext>('ai:context', instanceId),
    chats: () => call<AiChatSummary[]>('ai:chats'),
    chatGet: (id: string) => call<AiChat | null>('ai:chatGet', id),
    saveChat: (chat: AiChat) => call<AiChat>('ai:chatSave', chat),
    deleteChat: (id: string) => call<void>('ai:chatDelete', id),
    title: (messages: AiMessage[]) => call<string>('ai:title', messages)
  },
  skins: {
    list: () => call<SkinEntry[]>('skins:list'),
    browse: (params: SkinBrowseParams) => call<SkinBrowsePage>('skins:browse', params),
    installBrowsed: (hit: { id: string; name: string; model: 'classic' | 'slim' }) =>
      call<SkinEntry>('skins:installBrowsed', hit),
    importFile: (model: 'classic' | 'slim', name?: string) => call<SkinEntry | null>('skins:importFile', model, name),
    importData: (data: string, name: string, model: 'classic' | 'slim') =>
      call<SkinEntry>('skins:importData', data, name, model),
    remove: (id: string) => call<SkinEntry[]>('skins:delete', id),
    applyAccount: (id: string) => call<void>('skins:applyAccount', id),
    applyLocal: (instanceId: string, skinId: string) =>
      call<{ customSkinLoader: string; resourcePack: string }>('skins:applyLocal', instanceId, skinId)
  },
  news: {
    list: () => call<NewsItem[]>('news:list')
  },
  app: {
    openExternal: (url: string) => call<void>('app:openExternal', url),
    openPath: (target: string) => call<void>('app:openPath', target),
    chooseFile: (filters?: { name: string; extensions: string[] }[]) =>
      call<string | null>('app:chooseFile', filters),
    chooseFolder: () => call<string | null>('app:chooseFolder'),
    dataDir: () => call<string>('app:dataDir'),
    version: () => call<string>('app:version')
  },
  updates: {
    state: () => call<UpdateState>('updates:state'),
    check: () => call<UpdateState>('updates:check'),
    download: () => call<UpdateState>('updates:download'),
    install: () => call<UpdateState>('updates:install'),
    openRelease: () => call<void>('updates:openRelease')
  },
  window: {
    minimize: () => call<void>('window:minimize'),
    maximize: () => call<void>('window:maximize'),
    close: () => call<void>('window:close')
  }
}

export type ProgressPayload = DownloadProgress
