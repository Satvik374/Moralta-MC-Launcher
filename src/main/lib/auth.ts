import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { spawn } from 'node:child_process'
import type { ChildProcess } from 'node:child_process'
import { dataDir, dirs, ensureDir } from './paths'
import { fetchJson } from './http'
import type { Account, LaunchStatus, Settings, Instance } from '@shared/types'
import { broadcast } from './bus'

const ACCESS_TOKEN_URL = 'https://login.microsoftonline.com/consumers/oauth2/v2.0/token'
const DEVICE_CODE_URL = 'https://login.microsoftonline.com/consumers/oauth2/v2.0/devicecode'
const SCOPE = 'XboxLive.signin offline_access'

export interface MicrosoftTokens {
  accessToken: string
  refreshToken: string
  expiresAt: number
}

export interface MicrosoftProfile {
  id: string
  name: string
  skins?: { id: string; state: string; url: string; variant: string }[]
  capes?: { id: string; state: string; url: string; alias: string }[]
}

export async function startDeviceCode(clientId: string): Promise<{
  deviceCode: string
  userCode: string
  verificationUri: string
  expiresIn: number
  interval: number
  message: string
}> {
  const params = new URLSearchParams({ client_id: clientId, scope: SCOPE })
  const res = await fetch(DEVICE_CODE_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: params.toString()
  })
  if (!res.ok) {
    const body = await res.text()
    throw new Error(
      `Microsoft rejected the sign-in request (${res.status}). ${
        res.status === 400 || res.status === 401
          ? 'The configured Azure client ID does not allow device-code sign-in. Set your own client ID in Settings → Accounts.'
          : body.slice(0, 200)
      }`
    )
  }
  const data = (await res.json()) as {
    device_code: string
    user_code: string
    verification_uri: string
    expires_in: number
    interval: number
    message: string
  }
  return {
    deviceCode: data.device_code,
    userCode: data.user_code,
    verificationUri: data.verification_uri,
    expiresIn: data.expires_in,
    interval: data.interval,
    message: data.message
  }
}

interface TokenResponse {
  access_token?: string
  refresh_token?: string
  expires_in?: number
  error?: string
  error_description?: string
}

async function requestToken(clientId: string, body: Record<string, string>): Promise<TokenResponse> {
  const params = new URLSearchParams({ client_id: clientId, ...body })
  const res = await fetch(ACCESS_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: params.toString()
  })
  return (await res.json()) as TokenResponse
}

async function xboxLiveToken(msAccessToken: string): Promise<{ token: string; userHash: string; xuid: string }> {
  const body = {
    Properties: { AuthMethod: 'RPS', SiteName: 'user.auth.xboxlive.com', RpsTicket: `d=${msAccessToken}` },
    RelyingParty: 'http://auth.xboxlive.com',
    TokenType: 'JWT'
  }
  const res = await fetch('https://user.auth.xboxlive.com/user/authenticate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'x-xbl-contract-version': '1' },
    body: JSON.stringify(body)
  })
  if (!res.ok) throw new Error(`Xbox Live authentication failed (${res.status}).`)
  const data = (await res.json()) as { Token: string; DisplayClaims: { xui: { uhs: string; xid?: string }[] } }
  return { token: data.Token, userHash: data.DisplayClaims.xui[0].uhs, xuid: data.DisplayClaims.xui[0].xid ?? data.DisplayClaims.xui[0].uhs }
}

async function xstsToken(xblToken: string): Promise<{ token: string; userHash: string }> {
  const res = await fetch('https://xsts.auth.xboxlive.com/xsts/authorize', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'x-xbl-contract-version': '1' },
    body: JSON.stringify({
      Properties: { SandboxId: 'RETAIL', UserTokens: [xblToken] },
      RelyingParty: 'rp://api.minecraftservices.com/',
      TokenType: 'JWT'
    })
  })
  if (res.status === 401) {
    const data = (await res.json().catch(() => ({}))) as { XErr?: number }
    if (data.XErr === 2148916233) throw new Error('This Microsoft account does not own Minecraft: Java Edition.')
    if (data.XErr === 2148916238) throw new Error('This account is a child account. Ask a family organiser to allow it.')
    throw new Error('Xbox Live rejected the account. Sign in to xbox.com once and try again.')
  }
  if (!res.ok) throw new Error(`XSTS authorisation failed (${res.status}).`)
  const data = (await res.json()) as { Token: string; DisplayClaims: { xui: { uhs: string }[] } }
  return { token: data.Token, userHash: data.DisplayClaims.xui[0].uhs }
}

async function minecraftToken(xsts: string, userHash: string): Promise<{ access_token: string; expires_in: number }> {
  const res = await fetch('https://api.minecraftservices.com/authentication/login_with_xbox', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ identityToken: `XBL3.0 x=${userHash};${xsts}` })
  })
  if (!res.ok) throw new Error(`Minecraft services login failed (${res.status}).`)
  return (await res.json()) as { access_token: string; expires_in: number }
}

export async function getMinecraftProfile(accessToken: string): Promise<MicrosoftProfile> {
  const res = await fetch('https://api.minecraftservices.com/minecraft/profile', {
    headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' }
  })
  if (res.status === 404) throw new Error('This Microsoft account does not own Minecraft: Java Edition.')
  if (!res.ok) throw new Error(`Could not read the Minecraft profile (${res.status}).`)
  return (await res.json()) as MicrosoftProfile
}

/** Completes a device-code sign-in and returns the account plus raw tokens. */
export async function completeDeviceSignIn(
  clientId: string,
  deviceCode: string,
  intervalSeconds: number
): Promise<{ pending: true } | { pending: false; account: Account & { refreshToken: string; accessToken: string; xuid?: string } }> {
  const token = await requestToken(clientId, {
    grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
    device_code: deviceCode
  })
  if (token.error === 'authorization_pending') return { pending: true }
  if (token.error === 'slow_down') return { pending: true }
  if (token.error === 'expired_token') throw new Error('The sign-in code expired. Start again.')
  if (token.error || !token.access_token) {
    throw new Error(token.error_description ?? token.error ?? 'Microsoft sign-in failed.')
  }
  return finishSignIn(token.access_token, token.refresh_token ?? '')
}

async function finishSignIn(
  msAccessToken: string,
  refreshToken: string
): Promise<{ pending: false; account: Account & { refreshToken: string; accessToken: string; xuid?: string } }> {
  const xbl = await xboxLiveToken(msAccessToken)
  const xsts = await xstsToken(xbl.token)
  const mc = await minecraftToken(xsts.token, xsts.userHash)
  const profile = await getMinecraftProfile(mc.access_token)
  const skin = profile.skins?.find((s) => s.state === 'ACTIVE')
  const cape = profile.capes?.find((c) => c.state === 'ACTIVE')
  return {
    pending: false,
    account: {
      id: profile.id,
      type: 'microsoft',
      name: profile.name,
      uuid: profile.id,
      skinUrl: skin?.url,
      capeUrl: cape?.url,
      skinModel: skin?.variant === 'SLIM' ? 'slim' : 'classic',
      createdAt: Date.now(),
      expiresAt: Date.now() + Math.max(60, mc.expires_in - 60) * 1000,
      refreshToken,
      accessToken: mc.access_token,
      xuid: xbl.xuid
    }
  }
}

export async function refreshMicrosoftSession(
  clientId: string,
  refreshToken: string
): Promise<{ account: Account; accessToken: string; refreshToken: string }> {
  const token = await requestToken(clientId, { grant_type: 'refresh_token', refresh_token: refreshToken })
  if (token.error || !token.access_token) {
    throw new Error(token.error_description ?? 'Microsoft session expired. Sign in again.')
  }
  const result = await finishSignIn(token.access_token, token.refresh_token ?? refreshToken)
  return {
    account: result.account,
    accessToken: result.account.accessToken,
    refreshToken: result.account.refreshToken
  }
}

/**
 * Accepts any username the player types and turns it into a Minecraft-safe offline name.
 * Spaces become underscores, characters the game cannot render are dropped, and the
 * result is capped at the 16 character limit.
 */
export function normalizeOfflineName(raw: string): string {
  const name = String(raw ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .replace(/\s+/g, '_')
    .replace(/[^A-Za-z0-9_]/g, '')
    .slice(0, 16)
  if (!name) throw new Error('Enter a username to play offline.')
  return name
}

export function offlineUuid(name: string): string {
  const hash = crypto.createHash('md5').update(`OfflinePlayer:${name}`, 'utf8').digest()
  hash[6] = (hash[6] & 0x0f) | 0x30
  hash[8] = (hash[8] & 0x3f) | 0x80
  const hex = hash.toString('hex')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

export async function uploadSkin(accessToken: string, filePath: string, variant: 'classic' | 'slim'): Promise<void> {
  const buffer = fs.readFileSync(filePath)
  const form = new FormData()
  form.append('variant', variant === 'slim' ? 'slim' : 'classic')
  form.append('file', new Blob([new Uint8Array(buffer)], { type: 'image/png' }), 'skin.png')
  const res = await fetch('https://api.minecraftservices.com/minecraft/profile/skins', {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}` },
    body: form
  })
  if (res.status === 401) throw new Error('Your Microsoft session expired. Sign in again and retry.')
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new Error(`Skin upload failed (${res.status}). ${text.slice(0, 200)}`)
  }
}

/* ------------------------------------------------------------------ */
/* Launching                                                           */
/* ------------------------------------------------------------------ */

interface RunningGame {
  child: ChildProcess
  instance: Instance
  startedAt: number
  logFile: string
}

const running = new Map<string, RunningGame>()

export function launchStatus(): LaunchStatus {
  const entry = Array.from(running.values())[0]
  if (!entry) return { running: false }
  return {
    running: true,
    instanceId: entry.instance.id,
    pid: entry.child.pid,
    startedAt: entry.startedAt
  }
}

export function runningCount(): number {
  return running.size
}

export async function launchGame(options: {
  instance: Instance
  settings: Settings
  javaPath: string
  account: Account
  accessToken: string
  classpath: string
  nativesDir?: string
  serverArgs?: string[]
  json: {
    mainClass: string
    minecraftArguments?: string
    arguments?: { game: (string | { rules?: unknown[]; value: string | string[] })[]; jvm: (string | { rules?: unknown[]; value: string | string[] })[] }
    type?: string
    assets?: string
    assetIndex?: { id: string }
    logging?: { client?: { argument: string; file: { id: string } } }
  }
  onExit: (code: number | null) => void
}): Promise<LaunchStatus> {
  const { instance, settings, javaPath, account, accessToken, classpath, json } = options
  const nativesDir = options.nativesDir ?? path.join(dataDir(), 'versions', instance.mcVersion, 'natives')
  const assetsRoot = dirs.assets()
  const logDir = ensureDir(path.join(dirs.logs(), instance.id))
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const logFile = path.join(logDir, `launch-${stamp}.log`)

  const replacements: Record<string, string> = {
    auth_player_name: account.name,
    version_name: `${instance.mcVersion}${instance.loader !== 'vanilla' ? `-${instance.loader}` : ''}`,
    game_directory: instance.path,
    assets_root: assetsRoot,
    game_assets: path.join(assetsRoot, 'virtual', 'legacy'),
    assets_index_name: json.assetIndex?.id ?? json.assets ?? 'legacy',
    auth_uuid: account.uuid.replace(/-/g, ''),
    auth_access_token: accessToken,
    auth_session: accessToken,
    user_type: account.type === 'microsoft' ? 'msa' : 'legacy',
    version_type: json.type ?? 'release',
    user_properties: '{}',
    clientid: settings.microsoftClientId,
    auth_xuid: '',
    launcher_name: 'Moralta',
    launcher_version: '1.0.0',
    natives_directory: nativesDir,
    library_directory: path.join(dataDir(), 'libraries'),
    classpath_separator: process.platform === 'win32' ? ';' : ':',
    classpath,
    resolution_width: '1280',
    resolution_height: '720'
  }

  const substitute = (value: string): string =>
    value.replace(/\$\{([^}]+)\}/g, (match, key: string) => replacements[key] ?? match)

  const evalArgs = (entries: (string | { rules?: unknown[]; value: string | string[] })[] | undefined): string[] => {
    if (!entries) return []
    const out: string[] = []
    for (const entry of entries) {
      if (typeof entry === 'string') {
        out.push(substitute(entry))
        continue
      }
      const rules = entry.rules as { action: string; features?: Record<string, boolean>; os?: { name?: string } }[] | undefined
      if (rules && rules.length) {
        let allowed = false
        for (const rule of rules) {
          let matches = true
          if (rule.os?.name) {
            const osName = process.platform === 'win32' ? 'windows' : process.platform === 'darwin' ? 'osx' : 'linux'
            if (rule.os.name !== osName) matches = false
          }
          if (rule.features) {
            for (const value of Object.values(rule.features)) if (value) matches = false
          }
          if (matches) allowed = rule.action === 'allow'
        }
        if (!allowed) continue
      }
      if (Array.isArray(entry.value)) out.push(...entry.value.map(substitute))
      else out.push(substitute(entry.value))
    }
    return out
  }

  const memoryArgs = [`-Xms${Math.max(512, instance.minRam)}M`, `-Xmx${Math.max(instance.minRam, instance.maxRam)}M`]
  // Both values are whole command lines. Join first, then split: spreading a
  // string would turn every character into a separate JVM argument, which makes
  // the JVM fail with "Could not create the Java Virtual Machine".
  const extraJavaArgs = [settings.javaArgs, instance.javaArgs]
    .filter((value): value is string => Boolean(value && value.trim()))
    .join(' ')
    .split(/\s+/)
    .filter(Boolean)

  let jvmArgs: string[]
  if (json.arguments?.jvm?.length) {
    jvmArgs = evalArgs(json.arguments.jvm)
    if (!jvmArgs.some((arg) => arg === '-cp' || arg.startsWith('-Djava.class.path'))) {
      jvmArgs.push('-cp', classpath)
    }
    if (!jvmArgs.some((arg) => arg.startsWith('-Djava.library.path'))) {
      jvmArgs.push(`-Djava.library.path=${nativesDir}`)
    }
  } else {
    jvmArgs = [
      `-Djava.library.path=${nativesDir}`,
      '-cp',
      classpath,
      `-Dminecraft.launcher.brand=Moralta`,
      `-Dminecraft.launcher.version=1.0.0`
    ]
  }

  if (json.logging?.client) {
    const logConfig = path.join(assetsRoot, 'log_configs', json.logging.client.file.id)
    jvmArgs.push(json.logging.client.argument.replace('${path}', logConfig))
  }

  let gameArgs: string[]
  if (json.arguments?.game?.length) {
    gameArgs = evalArgs(json.arguments.game)
  } else if (json.minecraftArguments) {
    gameArgs = json.minecraftArguments.split(/\s+/).map(substitute)
  } else {
    gameArgs = []
  }
  const extraGameArgs = [settings.extraArgs, instance.extraArgs].filter(Boolean).join(' ').split(/\s+/).filter(Boolean)

  const args = [
    ...memoryArgs,
    ...extraJavaArgs,
    ...jvmArgs,
    json.mainClass,
    ...gameArgs,
    ...extraGameArgs,
    ...(options.serverArgs ?? [])
  ]

  ensureDir(instance.path)
  let executable = javaPath
  if (process.platform === 'win32' && /java\.exe$/i.test(javaPath)) {
    const javaw = javaPath.replace(/java\.exe$/i, 'javaw.exe')
    if (fs.existsSync(javaw)) executable = javaw
  }
  const logStream = fs.createWriteStream(logFile, { flags: 'a' })
  logStream.write(`[Moralta] ${new Date().toISOString()} launching ${instance.name} (${instance.mcVersion}, ${instance.loader})\n`)
  logStream.write(`[Moralta] java: ${executable}\n`)
  logStream.write(`[Moralta] command: ${executable} ${args.join(' ')}\n\n`)

  const child = spawn(executable, args, {
    cwd: instance.path,
    env: { ...process.env, JAVA_TOOL_OPTIONS: '' },
    windowsHide: false
  })

  running.set(instance.id, { child, instance, startedAt: Date.now(), logFile })

  child.stdout?.on('data', (data: Buffer) => {
    logStream.write(data)
    broadcast('launch:log', { instanceId: instance.id, line: data.toString('utf8') })
  })
  child.stderr?.on('data', (data: Buffer) => {
    logStream.write(data)
    broadcast('launch:log', { instanceId: instance.id, line: data.toString('utf8') })
  })
  child.on('error', (error) => {
    logStream.write(`\n[Moralta] failed to start: ${error.message}\n`)
    logStream.end()
    running.delete(instance.id)
    broadcast('launch:exit', { instanceId: instance.id, code: -1, error: error.message, logFile })
    options.onExit(-1)
  })
  child.on('close', (code) => {
    logStream.write(`\n[Moralta] process exited with code ${code}\n`)
    logStream.end()
    const entry = running.get(instance.id)
    running.delete(instance.id)
    const playTime = entry ? Date.now() - entry.startedAt : 0
    broadcast('launch:exit', { instanceId: instance.id, code, logFile, playTime })
    options.onExit(code)
  })

  return { running: true, instanceId: instance.id, pid: child.pid, startedAt: Date.now() }
}

export function killGame(instanceId?: string): void {
  const targets = instanceId ? [running.get(instanceId)].filter(Boolean) : Array.from(running.values())
  for (const entry of targets as RunningGame[]) {
    try {
      if (process.platform === 'win32' && entry.child.pid) {
        spawn('taskkill', ['/pid', String(entry.child.pid), '/f', '/t'], { windowsHide: true })
      } else {
        entry.child.kill('SIGTERM')
      }
    } catch {
      /* ignore */
    }
  }
}

export function launchesNow(): { instanceId: string; startedAt: number; logFile: string }[] {
  return Array.from(running.values()).map((r) => ({
    instanceId: r.instance.id,
    startedAt: r.startedAt,
    logFile: r.logFile
  }))
}
