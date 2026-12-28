import { safeStorage } from 'electron'
import path from 'node:path'
import fs from 'node:fs'
import { dirs, ensureDir, readJson, writeJson, dataDir } from './paths'
import { defaultSettings } from '@shared/defaults'
import type {
  Account,
  BackupInfo,
  CrashEntry,
  Instance,
  InstalledModpack,
  ModProfile,
  ServerEntry,
  Settings,
  SkinEntry
} from '@shared/types'

export interface StoredAccount extends Account {
  refreshToken?: string
  accessToken?: string
  xuid?: string
  encrypted?: boolean
}

interface Database {
  settings: Settings
  instances: Instance[]
  accounts: StoredAccount[]
  servers: ServerEntry[]
  crashes: CrashEntry[]
  skins: SkinEntry[]
  modpacks: InstalledModpack[]
  modProfiles: ModProfile[]
  backups: BackupInfo[]
  recentProjects: string[]
}

const dbFile = (): string => path.join(dataDir(), 'launcher.json')

let db: Database | null = null

function emptyDb(): Database {
  return {
    settings: { ...defaultSettings },
    instances: [],
    accounts: [],
    servers: [],
    crashes: [],
    skins: [],
    modpacks: [],
    modProfiles: [],
    backups: [],
    recentProjects: []
  }
}

export function loadDb(): Database {
  if (db) return db
  ensureDir(dataDir())
  const loaded = readJson<Partial<Database>>(dbFile(), {})
  const base = emptyDb()
  const settings = { ...base.settings, ...(loaded.settings ?? {}) }
  // The palette moved from the old indigo default to copper; carry stored defaults over.
  if (settings.accent === '#7c5cff') settings.accent = base.settings.accent
  // The launcher look is the Horizon blue now, so a saved copper accent moves once too.
  // App.tsx writes the saved accent as an inline style, which beats every stylesheet.
  if (settings.accent.toLowerCase() === '#e08a44') settings.accent = base.settings.accent
  db = {
    ...base,
    ...loaded,
    settings,
    instances: loaded.instances ?? [],
    accounts: loaded.accounts ?? [],
    servers: loaded.servers ?? [],
    crashes: loaded.crashes ?? [],
    skins: loaded.skins ?? [],
    modpacks: loaded.modpacks ?? [],
    modProfiles: loaded.modProfiles ?? [],
    backups: loaded.backups ?? [],
    recentProjects: loaded.recentProjects ?? []
  }
  return db
}

export function saveDb(): void {
  if (!db) return
  writeJson(dbFile(), db)
}

/* ---------------- settings ---------------- */

export function getSettings(): Settings {
  return loadDb().settings
}

export function updateSettings(patch: Partial<Settings>): Settings {
  const database = loadDb()
  database.settings = { ...database.settings, ...patch }
  saveDb()
  return database.settings
}

/* ---------------- instances ---------------- */

export function listInstances(): Instance[] {
  return loadDb().instances
}

export function getInstance(id: string): Instance | undefined {
  return loadDb().instances.find((i) => i.id === id)
}

export function addInstance(instance: Instance): Instance {
  const database = loadDb()
  database.instances.push(instance)
  saveDb()
  return instance
}

export function updateInstance(id: string, patch: Partial<Instance>): Instance | undefined {
  const database = loadDb()
  const instance = database.instances.find((i) => i.id === id)
  if (!instance) return undefined
  Object.assign(instance, patch)
  saveDb()
  return instance
}

export function removeInstance(id: string): void {
  const database = loadDb()
  database.instances = database.instances.filter((i) => i.id !== id)
  database.modpacks = database.modpacks.filter((m) => m.instanceId !== id)
  saveDb()
}

/* ---------------- accounts ---------------- */

function encrypt(value: string): string {
  try {
    if (safeStorage.isEncryptionAvailable()) {
      return `enc:${safeStorage.encryptString(value).toString('base64')}`
    }
  } catch {
    /* fall back to plain storage below */
  }
  return `raw:${Buffer.from(value, 'utf8').toString('base64')}`
}

function decrypt(value: string | undefined): string | undefined {
  if (!value) return undefined
  try {
    if (value.startsWith('enc:')) {
      return safeStorage.decryptString(Buffer.from(value.slice(4), 'base64'))
    }
    if (value.startsWith('raw:')) {
      return Buffer.from(value.slice(4), 'base64').toString('utf8')
    }
  } catch {
    return undefined
  }
  return value
}

export function listAccounts(): Account[] {
  return loadDb().accounts.map(({ refreshToken: _r, accessToken: _a, ...rest }) => rest)
}

export function getAccountRecord(id: string): StoredAccount | undefined {
  return loadDb().accounts.find((a) => a.id === id)
}

export function getActiveAccountRecord(): StoredAccount | undefined {
  return loadDb().accounts.find((a) => a.active)
}

export function upsertAccount(account: StoredAccount): StoredAccount {
  const database = loadDb()
  const existingIndex = database.accounts.findIndex((a) => a.id === account.id)
  // A caller that only updates profile fields must not wipe the stored tokens.
  const tokens: Partial<StoredAccount> = {}
  if (account.refreshToken !== undefined) tokens.refreshToken = encrypt(account.refreshToken)
  if (account.accessToken !== undefined) tokens.accessToken = encrypt(account.accessToken)
  const record: StoredAccount = { ...account, ...tokens, encrypted: true }
  if (existingIndex >= 0) database.accounts[existingIndex] = { ...database.accounts[existingIndex], ...record }
  else database.accounts.push(record)
  saveDb()
  return record
}

export function accountSecrets(id: string): { refreshToken?: string; accessToken?: string } {
  const record = getAccountRecord(id)
  if (!record) return {}
  return { refreshToken: decrypt(record.refreshToken), accessToken: decrypt(record.accessToken) }
}

export function setActiveAccount(id: string): void {
  const database = loadDb()
  for (const account of database.accounts) account.active = account.id === id
  saveDb()
}

export function removeAccount(id: string): void {
  const database = loadDb()
  const wasActive = database.accounts.find((a) => a.id === id)?.active
  database.accounts = database.accounts.filter((a) => a.id !== id)
  if (wasActive && database.accounts.length) database.accounts[0].active = true
  saveDb()
}

/* ---------------- servers ---------------- */

export function listServers(): ServerEntry[] {
  return loadDb().servers
}

export function addServer(entry: ServerEntry): ServerEntry {
  const database = loadDb()
  const existing = database.servers.find((s) => s.ip.toLowerCase() === entry.ip.toLowerCase())
  if (existing) {
    Object.assign(existing, { ...entry, id: existing.id, addedAt: existing.addedAt })
    saveDb()
    return existing
  }
  database.servers.push(entry)
  saveDb()
  return entry
}

export function updateServer(id: string, patch: Partial<ServerEntry>): ServerEntry | undefined {
  const database = loadDb()
  const entry = database.servers.find((s) => s.id === id)
  if (!entry) return undefined
  Object.assign(entry, patch)
  saveDb()
  return entry
}

export function removeServer(id: string): void {
  const database = loadDb()
  database.servers = database.servers.filter((s) => s.id !== id)
  saveDb()
}

/* ---------------- crashes ---------------- */

export function addCrash(entry: CrashEntry): CrashEntry {
  const database = loadDb()
  database.crashes.unshift(entry)
  database.crashes = database.crashes.slice(0, 100)
  saveDb()
  return entry
}

export function listCrashes(): CrashEntry[] {
  return loadDb().crashes
}

export function clearCrashes(): void {
  loadDb().crashes = []
  saveDb()
}

/* ---------------- skins ---------------- */

export function listSkins(): SkinEntry[] {
  return loadDb().skins
}

export function addSkin(entry: SkinEntry): SkinEntry {
  const database = loadDb()
  database.skins.unshift(entry)
  saveDb()
  return entry
}

export function removeSkin(id: string): void {
  const database = loadDb()
  database.skins = database.skins.filter((s) => s.id !== id)
  saveDb()
}

/* ---------------- modpacks ---------------- */

export function listInstalledModpacks(): InstalledModpack[] {
  return loadDb().modpacks
}

export function addInstalledModpack(pack: InstalledModpack): void {
  const database = loadDb()
  database.modpacks = database.modpacks.filter(
    (p) => !(p.instanceId === pack.instanceId && p.name === pack.name)
  )
  database.modpacks.push(pack)
  saveDb()
}

/* ---------------- mod profiles ---------------- */

export function listModProfiles(instanceId?: string): ModProfile[] {
  const profiles = loadDb().modProfiles
  return instanceId ? profiles.filter((p) => p.instanceId === instanceId) : profiles
}

export function addModProfile(profile: ModProfile): ModProfile {
  const database = loadDb()
  database.modProfiles = database.modProfiles.filter(
    (p) => !(p.instanceId === profile.instanceId && p.name === profile.name)
  )
  database.modProfiles.push(profile)
  saveDb()
  return profile
}

export function removeModProfile(id: string): void {
  const database = loadDb()
  database.modProfiles = database.modProfiles.filter((p) => p.id !== id)
  saveDb()
}

/* ---------------- backups ---------------- */

export function listBackups(): BackupInfo[] {
  return loadDb().backups
}

export function addBackup(entry: BackupInfo): void {
  const database = loadDb()
  database.backups.unshift(entry)
  const settings = database.settings
  const overflow = database.backups.filter((b) => b.kind === entry.kind).slice(settings.maxBackups)
  if (overflow.length) {
    const keep = new Set(overflow.map((b) => b.id))
    database.backups = database.backups.filter((b) => !keep.has(b.id))
    saveDb()
    for (const old of overflow) {
      try {
        fs.rmSync(old.file, { force: true })
      } catch {
        /* best effort cleanup */
      }
    }
    return
  }
  saveDb()
}

export function removeBackupRecord(id: string): void {
  const database = loadDb()
  database.backups = database.backups.filter((b) => b.id !== id)
  saveDb()
}

/* ---------------- misc ---------------- */

export function ensureDataDirs(): void {
  ensureDir(dirs.instances())
  ensureDir(dirs.meta())
  ensureDir(dirs.cache())
  ensureDir(dirs.java())
  ensureDir(dirs.logs())
  ensureDir(dirs.backups())
  ensureDir(dirs.skins())
  ensureDir(dirs.diagnostics())
}
