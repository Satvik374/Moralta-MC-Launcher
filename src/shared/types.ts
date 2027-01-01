/* Shared domain types used by both the Electron main process and the renderer. */

export type LoaderKind = 'vanilla' | 'fabric' | 'quilt' | 'forge' | 'neoforge' | 'optifine'

export interface McVersion {
  id: string
  type: 'release' | 'snapshot' | 'old_beta' | 'old_alpha' | string
  releaseTime: string
}

export interface Instance {
  id: string
  name: string
  mcVersion: string
  loader: LoaderKind
  loaderVersion?: string
  path: string
  icon?: string
  color?: string
  javaPath?: string
  javaMajor?: number
  minRam: number
  maxRam: number
  javaArgs?: string
  extraArgs?: string
  createdAt: number
  lastPlayed?: number
  playTimeMs: number
  favorite?: boolean
  notes?: string
  backupBeforeLaunch?: boolean
  installed: boolean
  installedAt?: number
  description?: string
  modProfile?: string
}

export interface CreateInstanceInput {
  name: string
  mcVersion: string
  loader: LoaderKind
  loaderVersion?: string
  path?: string
  icon?: string
  color?: string
  description?: string
  maxRam?: number
  minRam?: number
}

export interface Account {
  id: string
  type: 'microsoft' | 'offline'
  name: string
  uuid: string
  skinUrl?: string
  capeUrl?: string
  active?: boolean
  createdAt: number
  expiresAt?: number
  skinModel?: 'classic' | 'slim'
}

export interface JavaRuntime {
  path: string
  version: string
  major: number
  arch: string
  vendor: string
  source: 'detected' | 'managed'
}

export interface Settings {
  theme: 'dark' | 'light'
  accent: string
  background: 'aurora' | 'landscape' | 'minimal' | 'custom'
  backgroundImage?: string
  music: boolean
  animations: boolean
  reduceTransparency: boolean
  showSnapshots: boolean
  ramMin: number
  ramMax: number
  javaArgs: string
  extraArgs: string
  autoJava: boolean
  autoDownloadJava: boolean
  javaPath: string
  closeOnLaunch: boolean
  keepLauncherOpen: boolean
  showConsole: boolean
  downloadConcurrency: number
  autoBackup: boolean
  backupIntervalHours: number
  maxBackups: number
  backupBeforeLaunch: boolean
  microsoftClientId: string
  curseforgeKey: string
  aiKey: string
  aiBaseUrl: string
  aiModel: string
  curseforgeEnabled: boolean
  dashboardSections: string[]
  sidebarOrder: string[]
  lastInstanceId?: string
  /** Set once the first-run "Import Minecraft data" prompt has been shown. */
  importOffered?: boolean
  /** Look for a newer launcher release on start-up and download it in the background. */
  autoUpdateCheck: boolean
}

export type SettingsPatch = Partial<Settings>

/* ------------------------- importing other launchers ------------------------- */

export interface DetectedImportInstance {
  /** Stable key within its launcher (the folder name). */
  key: string
  name: string
  sourcePath: string
  mcVersion?: string
  loader: LoaderKind
  loaderVersion?: string
  counts: { mods: number; resourcepacks: number; shaderpacks: number; configs: number }
  sizeBytes: number
}

export interface DetectedLauncher {
  id: string
  name: string
  path: string
  /** Instance-based launchers hold many profiles; vanilla-style launchers hold one game folder. */
  kind: 'instance-based' | 'single'
  instances: DetectedImportInstance[]
  totalBytes: number
}

export interface ImportedInstanceSummary {
  id: string
  name: string
  mcVersion: string
  loader: LoaderKind
  mods: number
  resourcepacks: number
  shaderpacks: number
  sizeBytes: number
  /** The source had no version metadata, so the newest release was assumed. */
  guessedVersion?: boolean
}

export interface ImportResult {
  launcherId: string
  launcherName: string
  instances: ImportedInstanceSummary[]
  warnings: string[]
  skipped: { instance: string; reason: string }[]
  sizeBytes: number
}

export interface ModDependency {
  id: string
  version?: string
  optional?: boolean
  kind?: 'required' | 'optional' | 'embedded' | 'incompatible' | 'breaks'
}

export interface InstalledMod {
  fileName: string
  modId: string
  name: string
  version: string
  description?: string
  authors: string[]
  loader: string
  enabled: boolean
  dependencies: ModDependency[]
  sizeBytes: number
  icon?: string
  projectId?: string
  updateAvailable?: string
  source: 'modrinth' | 'curseforge' | 'local'
}

export interface SearchHit {
  id: string
  slug: string
  title: string
  description: string
  author?: string
  iconUrl?: string
  downloads: number
  follows: number
  categories: string[]
  versions: string[]
  loaders: string[]
  projectType: string
  updated?: string
  featured?: boolean
}

export interface SearchParams {
  query?: string
  projectType?: 'mod' | 'modpack' | 'shader' | 'resourcepack' | 'datapack'
  gameVersion?: string
  loader?: string
  category?: string
  environment?: string
  sort?: 'relevance' | 'downloads' | 'follows' | 'newest' | 'updated'
  offset?: number
  limit?: number
  featuredOnly?: boolean
}

export interface ModVersionFile {
  url: string
  filename: string
  size: number
  primary?: boolean
  hashes?: Record<string, string>
}

export interface ModVersion {
  id: string
  name: string
  versionNumber: string
  gameVersions: string[]
  loaders: string[]
  downloads: number
  datePublished: string
  files: ModVersionFile[]
  dependencies: { projectId?: string; versionId?: string; dependencyType: string; fileName?: string }[]
  changelog?: string
}

export interface ProjectDetail extends Omit<SearchHit, 'versions'> {
  body?: string
  gallery?: string[]
  sourceUrl?: string
  issuesUrl?: string
  versions?: ModVersion[]
  license?: string
}

export interface InstallRequest {
  instanceId: string
  source: 'modrinth' | 'curseforge'
  projectId: string
  versionId?: string
  projectType?: 'mod' | 'modpack' | 'shader' | 'resourcepack' | 'datapack'
}

export interface InstallResult {
  installed: { name: string; fileName: string }[]
  warnings: string[]
}

export interface DownloadProgress {
  id: string
  label: string
  stage: string
  current: number
  total: number
  bytes?: number
  totalBytes?: number
  done?: boolean
  error?: string
}

export interface LaunchStatus {
  running: boolean
  instanceId?: string
  pid?: number
  startedAt?: number
  exited?: boolean
  exitCode?: number | null
}

export interface ServerEntry {
  id: string
  name: string
  ip: string
  icon?: string
  notes?: string
  favorite?: boolean
  addedAt: number
  lastJoined?: number
  joinCount?: number
  version?: string
  motd?: string
  players?: { online: number; max: number }
  ping?: number
  onlineFlag?: boolean
  source?: 'manual' | 'lan' | 'import'
}

export interface ServerPing {
  online: boolean
  latency?: number
  version?: string
  protocol?: number
  players?: { online: number; max: number; sample?: { name: string; id: string }[] }
  motd?: string
  favicon?: string
  error?: string
}

export interface WorldInfo {
  folder: string
  name: string
  lastPlayed?: number
  sizeBytes: number
  version?: string
  seed?: string
  gameType?: string
  difficulty?: string
  hardcore?: boolean
  hasIcon: boolean
  backups: BackupInfo[]
}

export interface BackupInfo {
  id: string
  file: string
  instanceId: string
  worldFolder?: string
  kind: 'world' | 'instance' | 'mods' | 'manual'
  createdAt: number
  sizeBytes: number
  label?: string
}

export interface CrashEntry {
  id: string
  instanceId: string
  instanceName: string
  createdAt: number
  exitCode?: number | null
  headline: string
  summary: string
  severity: 'info' | 'warning' | 'error' | 'fatal'
  causes: CrashCause[]
  logFile?: string
  reportFile?: string
}

export interface CrashCause {
  title: string
  detail: string
  confidence: 'low' | 'medium' | 'high'
  fixes: string[]
  action?: 'open-java' | 'open-mods' | 'open-settings' | 'install-dependency' | 'open-logs' | 'open-shaders'
}

export interface NewsItem {
  id: string
  title: string
  summary: string
  date: string
  image?: string
  url?: string
  category: string
}

export interface SystemInfo {
  os: string
  arch: string
  cpu: string
  cpuCores: number
  totalRamMb: number
  freeRamMb: number
  gpu: string
  java: JavaRuntime[]
  appVersion: string
  dataDir: string
  activeInstanceId?: string
}

export interface SystemStats {
  cpuPercent: number
  usedRamMb: number
  totalRamMb: number
  gpu?: string
  javaProcesses: number
  gameRamMb?: number
  timestamp: number
}

export interface PerformanceProfile {
  id: string
  name: string
  description: string
  ram: number
  javaArgs: string
  mods: string[]
  target: 'low-end' | 'balanced' | 'high-end'
  score: number
}

export interface ModProfile {
  id: string
  instanceId: string
  name: string
  enabledFiles: string[]
  disabledFiles: string[]
  createdAt: number
}

export interface CompatibilityReport {
  missing: { modId: string; requiredBy: string }[]
  duplicateIds: { modId: string; files: string[] }[]
  loaderMismatch: string[]
  disabledDependencies: { modId: string; requiredBy: string }[]
  conflicts: { a: string; b: string; reason: string }[]
  healthy: boolean
}

export interface DependencyNode {
  id: string
  name: string
  version: string
  enabled: boolean
  missing?: boolean
  children: string[]
}

export interface DiagnosticBundle {
  path: string
}

export interface AiMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
  /** Image data URLs attached to a user message, sent to a vision-capable model. */
  images?: string[]
}

export interface AiContext {
  instanceId?: string
  instanceName?: string
  mcVersion?: string
  loader?: string
  mods: string[]
  crashLog?: string
  system?: Partial<SystemInfo>
}

/** One launcher action the assistant carried out through a tool call. */
export interface AiAction {
  tool: string
  summary: string
  ok: boolean
  detail?: string
}

export interface AiReply {
  content: string
  actions: AiAction[]
}

/* ------------------------------ saved AI chats ------------------------------ */

export interface AiChatMessage extends AiMessage {
  actions?: AiAction[]
}

export interface AiChatSummary {
  id: string
  title: string
  createdAt: number
  updatedAt: number
  messageCount: number
  instanceId?: string
}

export interface AiChat extends AiChatSummary {
  messages: AiChatMessage[]
}

export interface SkinEntry {
  id: string
  name: string
  file: string
  model: 'classic' | 'slim'
  createdAt: number
  dataUrl?: string
  appliedTo?: string
  /** Catalogue id this skin was installed from, used to avoid duplicate installs. */
  sourceId?: string
}

export interface SkinBrowseHit {
  id: string
  name: string
  model: 'classic' | 'slim'
  previewUrl: string
  renderUrl: string
  downloadUrl: string
  author?: string
  tags: string[]
  downloads: number
  legacy: boolean
  pageUrl?: string
}

export interface SkinBrowseParams {
  query?: string
  page?: number
  model?: 'classic' | 'slim'
  sort?: 'downloads' | 'new' | 'popular'
}

export interface SkinBrowsePage {
  hits: SkinBrowseHit[]
  total: number
  page: number
  pages: number
}

/* --------------------------- instance screenshots --------------------------- */

export interface ScreenshotEntry {
  name: string
  sizeBytes: number
  modified: number
  width: number
  height: number
  /** Downscaled data URL used by the grid; empty when the image could not be decoded. */
  thumb: string
}

export interface ScreenshotList {
  /** Absolute path of the screenshots folder, for "open folder" actions. */
  dir: string
  shots: ScreenshotEntry[]
}

export interface LogFile {
  name: string
  path: string
  sizeBytes: number
  modified: number
}

export interface AuthDeviceCode {
  deviceCode: string
  userCode: string
  verificationUri: string
  expiresIn: number
  interval: number
  message: string
}

export interface AuthPollResult {
  status: 'pending' | 'success' | 'error'
  account?: Account
  error?: string
  slowDown?: boolean
}

export interface ModpackManifestEntry {
  name: string
  version: string
  author: string
  description: string
  mcVersion: string
  loader: string
  mods: number
  downloads: number
  iconUrl?: string
  categories: string[]
  projectId?: string
  source: 'modrinth' | 'curseforge' | 'local'
}

export interface InstalledModpack extends ModpackManifestEntry {
  instanceId: string
  installedAt: number
  versionId?: string
}

/* ------------------------------ launcher updates ----------------------------- */

export type UpdatePhase =
  | 'idle'
  | 'checking'
  | 'up-to-date'
  | 'available'
  | 'downloading'
  | 'ready'
  | 'installing'
  | 'error'

export interface UpdateInfo {
  available: boolean
  currentVersion: string
  latestVersion: string
  releaseName?: string
  notes?: string
  publishedAt?: string
  releaseUrl?: string
  assetName?: string
  assetSize?: number
  assetUrl?: string
  /** Lowercase hex SHA-256 from the GitHub asset digest. An installer asset
   *  is only offered when this is present; no digest means no download. */
  assetSha256?: string
}

export interface UpdateState {
  phase: UpdatePhase
  currentVersion: string
  info?: UpdateInfo
  /** Download progress, 0-100. */
  percent?: number
  received?: number
  total?: number
  error?: string
}

export interface BotConnectInput {
  host: string
  port?: number
  username: string
  version?: string
  firstPerson: boolean
  viewDistance: number
}

export interface BotLogLine {
  at: number
  kind: 'info' | 'chat' | 'event' | 'error'
  text: string
}

export interface BotStatus {
  state: 'idle' | 'connecting' | 'online' | 'error'
  host?: string
  port?: number
  username?: string
  version?: string
  position?: { x: number; y: number; z: number }
  health?: number
  food?: number
  dimension?: string
  players?: string[]
  entities?: number
  viewerUrl?: string
  firstPerson?: boolean
  startedAt?: number
  error?: string
  log: BotLogLine[]
}
