import path from 'node:path'
import { dataDir } from './paths'
import { getInstance, getActiveAccountRecord, accountSecrets, updateInstance, getSettings, upsertAccount, setActiveAccount } from './store'
import { detectJavaRuntimes, javaMajorFor, resolveJava } from './java'
import { ensureInstanceReady, classpathFor, loaderVersionId, versionIsInstalled } from './installer'
import { resolveVersionChain } from './mojang'
import { killGame, launchGame, launchStatus, refreshMicrosoftSession } from './auth'
import type { Account, Instance, LaunchStatus } from '@shared/types'
import { broadcast } from './bus'
import { analyzeCrash } from './crash'
import { backupWorld } from './worlds'

async function resolveAccount(): Promise<{ account: Account; accessToken: string }> {
  const record = getActiveAccountRecord()
  if (!record) throw new Error('No account selected. Add a Minecraft account first.')
  if (record.type === 'offline') {
    return {
      account: {
        id: record.id,
        type: 'offline',
        name: record.name,
        uuid: record.uuid,
        createdAt: record.createdAt
      },
      accessToken: '0'.repeat(32)
    }
  }
  const secrets = accountSecrets(record.id)
  const expiring = !record.expiresAt || record.expiresAt - Date.now() < 120000
  if (expiring || !secrets.accessToken) {
    if (!secrets.refreshToken) throw new Error('This Microsoft session expired. Sign in again.')
    const settings = getSettings()
    const refreshed = await refreshMicrosoftSession(settings.microsoftClientId, secrets.refreshToken)
    upsertAccount({
      ...refreshed.account,
      active: record.active,
      refreshToken: refreshed.refreshToken,
      accessToken: refreshed.accessToken
    })
    setActiveAccount(record.id)
    return { account: refreshed.account, accessToken: refreshed.accessToken }
  }
  const profile = {
    id: record.id,
    type: 'microsoft' as const,
    name: record.name,
    uuid: record.uuid,
    skinUrl: record.skinUrl,
    capeUrl: record.capeUrl,
    createdAt: record.createdAt,
    expiresAt: record.expiresAt
  }
  return { account: profile, accessToken: secrets.accessToken }
}

export async function launchInstance(instanceId: string, quickJoin?: string): Promise<LaunchStatus> {
  const instance = getInstance(instanceId)
  if (!instance) throw new Error('Instance not found.')
  const settings = getSettings()
  if (launchStatus().running) throw new Error('A game is already running. Close it before launching another instance.')

  const { account, accessToken } = await resolveAccount()
  const java = await resolveJava(instance.mcVersion, instance.javaPath || settings.javaPath || undefined, settings.autoDownloadJava, (stage, current, total) => {
    broadcast('progress', { id: `install-${instance.id}`, label: instance.name, stage, current, total })
  })

  if (!(await versionIsInstalled(instance))) {
    await ensureInstanceReady(instance, settings, java.path, (stage, current, total) => {
      broadcast('progress', { id: `install-${instance.id}`, label: instance.name, stage, current, total })
    })
    updateInstance(instance.id, { installed: true, installedAt: Date.now() })
  }

  // The world zip is synchronous work on the main process. Doing it here means
  // the window cannot answer Windows until it ends, and Windows calls that
  // "Not Responding". So the backup is moved to after the game is started.
  const wantBackup = instance.backupBeforeLaunch ?? settings.backupBeforeLaunch

  const versionId = loaderVersionId(instance)
  const json = await resolveVersionChain(versionId)
  const classpath = classpathFor(json, instance.mcVersion)

  const serverArgs = quickJoin
    ? ['--server', quickJoin.split(':')[0], '--port', quickJoin.split(':')[1] ?? '25565']
    : undefined

  const status = await launchGame({
    instance,
    settings,
    javaPath: java.path,
    account,
    accessToken,
    classpath,
    nativesDir: path.join(dataDir(), 'versions', versionId, 'natives'),
    serverArgs,
    json,
    onExit: (code) => {
      const started = status.startedAt ?? Date.now()
      const playTime = Date.now() - started
      const current = getInstance(instance.id)
      updateInstance(instance.id, {
        lastPlayed: Date.now(),
        playTimeMs: (current?.playTimeMs ?? 0) + playTime
      })
      if (code !== 0) analyzeCrash(instance, code)
    }
  })
  updateInstance(instance.id, { lastPlayed: Date.now(), javaPath: java.path, javaMajor: java.major })
  if (wantBackup) deferWorldBackup(instance)
  return status
}

// Back up in the background, a few seconds after the game is up, and say so in
// the window so a short freeze has a reason on screen.
function deferWorldBackup(instance: Instance): void {
  setTimeout(() => {
    const id = `backup-${instance.id}`
    // The player may quit the game in these five seconds. Then there is nothing to protect.
    if (!launchStatus().running) return
    broadcast('progress', { id, label: instance.name, stage: 'Backing up world', current: 0, total: 0 })
    try {
      backupWorld(instance, undefined, 'pre-launch')
      // `done` is what releases the dock and the Play button; without it they stay busy.
      broadcast('progress', { id, label: instance.name, stage: 'Backup done', current: 1, total: 1, done: true })
    } catch (err) {
      /* backups are best effort, but the dock must not stay busy */
      broadcast('progress', {
        id,
        label: instance.name,
        stage: 'Backup skipped',
        current: 1,
        total: 1,
        done: true,
        error: `Backup failed: ${(err as Error).message}`
      })
    }
  }, 5000)
}

export async function stopInstance(): Promise<void> {
  killGame()
}

export async function preflight(instanceId: string): Promise<{
  java: { path: string; major: number; matches: boolean }
  installed: boolean
  account?: { name: string; type: string }
  warnings: string[]
  ready: boolean
}> {
  const instance = getInstance(instanceId)
  if (!instance) throw new Error('Instance not found.')
  const settings = getSettings()
  const warnings: string[] = []
  const installed = await versionIsInstalled(instance)
  let java: { path: string; major: number; matches: boolean } = { path: '', major: 0, matches: false }
  try {
    java = await resolveJava(instance.mcVersion, instance.javaPath || settings.javaPath || undefined, false)
    if (!java.matches) {
      warnings.push(
        `This version needs Java ${javaMajorFor(instance.mcVersion)}. Detected Java ${java.major}. Enable automatic Java downloads or install the right version.`
      )
    }
  } catch (error) {
    warnings.push((error as Error).message)
  }
  const record = getActiveAccountRecord()
  if (!record) warnings.push('No account selected.')
  return {
    java,
    installed,
    account: record ? { name: record.name, type: record.type } : undefined,
    warnings,
    ready: warnings.length === 0
  }
}

export async function javaList(): Promise<Awaited<ReturnType<typeof detectJavaRuntimes>>> {
  return detectJavaRuntimes(true)
}

export function gameLogLocation(instanceId: string): string {
  const instance = getInstance(instanceId)
  return instance ? path.join(instance.path, 'logs', 'latest.log') : ''
}
