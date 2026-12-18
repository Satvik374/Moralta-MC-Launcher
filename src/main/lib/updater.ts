import { app, shell } from 'electron'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { Readable } from 'node:stream'
import { broadcast } from './bus'
import { ensureDir } from './paths'
import { getSettings } from './store'
import { fetchJson } from './http'
import type { UpdateInfo, UpdateState } from '@shared/types'

const REPO = 'Satvik374/Moralta-MC-Launcher'
const LATEST_RELEASE_URL = `https://api.github.com/repos/${REPO}/releases/latest`
const RELEASES_PAGE = `https://github.com/${REPO}/releases/latest`
const USER_AGENT = 'Moralta-Launcher'

interface GithubRelease {
  tag_name?: string
  name?: string
  body?: string
  published_at?: string
  html_url?: string
  prerelease?: boolean
  draft?: boolean
  assets?: { name: string; size: number; browser_download_url: string }[]
}

let state: UpdateState = { phase: 'idle', currentVersion: '' }
let downloadedFile: string | null = null
let activeDownload: Promise<UpdateState> | null = null
let activeCheck: Promise<UpdateState> | null = null

function currentVersion(): string {
  return app.getVersion()
}

function publish(patch: Omit<Partial<UpdateState>, 'currentVersion'>): UpdateState {
  state = { ...state, ...patch, currentVersion: currentVersion() }
  broadcast('update:state', state)
  return state
}

export function updateState(): UpdateState {
  return { ...state, currentVersion: currentVersion() }
}

/** Compares dotted versions, ignoring a leading `v` and any pre-release suffix. */
export function compareVersions(a: string, b: string): number {
  const parts = (value: string): number[] =>
    String(value ?? '')
      .replace(/^v/i, '')
      .split(/[-+]/)[0]
      .split('.')
      .map((part) => Number.parseInt(part, 10) || 0)
  const left = parts(a)
  const right = parts(b)
  const length = Math.max(left.length, right.length)
  for (let index = 0; index < length; index += 1) {
    const diff = (left[index] ?? 0) - (right[index] ?? 0)
    if (diff !== 0) return diff > 0 ? 1 : -1
  }
  return 0
}

function infoFrom(release: GithubRelease): UpdateInfo {
  const latestVersion = String(release.tag_name ?? '').replace(/^v/i, '')
  const asset = (release.assets ?? []).find((entry) => entry.name.toLowerCase().endsWith('.msi'))
  return {
    available: Boolean(latestVersion) && compareVersions(latestVersion, currentVersion()) > 0,
    currentVersion: currentVersion(),
    latestVersion: latestVersion || currentVersion(),
    releaseName: release.name || release.tag_name,
    notes: (release.body ?? '').trim(),
    publishedAt: release.published_at,
    releaseUrl: release.html_url || RELEASES_PAGE,
    assetName: asset?.name,
    assetSize: asset?.size,
    assetUrl: asset?.browser_download_url
  }
}

export function checkForUpdates(): Promise<UpdateState> {
  if (activeCheck) return activeCheck
  activeCheck = (async (): Promise<UpdateState> => {
    publish({ phase: 'checking', info: undefined, error: undefined, percent: undefined, received: undefined, total: undefined })
    try {
      const release = await fetchJson<GithubRelease>(LATEST_RELEASE_URL, {
        headers: { 'User-Agent': USER_AGENT, Accept: 'application/vnd.github+json' }
      })
      const info = infoFrom(release)
      return publish({ phase: info.available ? 'available' : 'up-to-date', info })
    } catch (error) {
      return publish({ phase: 'error', error: (error as Error).message })
    }
  })().finally(() => {
    activeCheck = null
  })
  return activeCheck
}

async function downloadTo(
  url: string,
  dest: string,
  onProgress: (received: number, total: number) => void
): Promise<void> {
  const parsed = new URL(url)
  if (parsed.protocol !== 'https:') throw new Error('Refusing to download an update over an insecure connection.')
  const response = await fetch(parsed, {
    headers: { 'User-Agent': USER_AGENT, Accept: 'application/octet-stream' },
    redirect: 'follow'
  })
  if (!response.ok || !response.body) throw new Error(`The download failed with HTTP ${response.status}.`)
  const total = Number(response.headers.get('content-length') ?? 0)
  const out = fs.createWriteStream(dest)
  let received = 0
  let lastReport = 0
  try {
    const body = Readable.fromWeb(response.body as unknown as import('node:stream/web').ReadableStream<Uint8Array>)
    for await (const chunk of body) {
      const buffer = Buffer.from(chunk as Uint8Array)
      received += buffer.length
      if (!out.write(buffer)) await new Promise<void>((resolve) => out.once('drain', resolve))
      const now = Date.now()
      if (now - lastReport > 200) {
        lastReport = now
        onProgress(received, total)
      }
    }
    await new Promise<void>((resolve, reject) => out.end((error?: Error | null) => (error ? reject(error) : resolve())))
  } catch (error) {
    out.destroy()
    throw error
  }
  onProgress(received, total)
}

async function runDownload(): Promise<UpdateState> {
  const info = state.info
  if (!info?.available) throw new Error('There is no update to download right now.')
  if (state.phase === 'ready' && downloadedFile && fs.existsSync(downloadedFile)) return updateState()
  if (!info.assetUrl || !info.assetName) {
    throw new Error('This release has no Windows installer attached — open the release page to download it.')
  }
  const folder = ensureDir(path.join(os.tmpdir(), 'moralta-update'))
  const dest = path.join(folder, info.assetName)
  const part = `${dest}.part`
  publish({ phase: 'downloading', percent: 0, received: 0, total: info.assetSize ?? 0, error: undefined })
  try {
    await downloadTo(info.assetUrl, part, (received, total) => {
      publish({
        phase: 'downloading',
        percent: total ? Math.min(99, Math.floor((received / total) * 100)) : 0,
        received,
        total
      })
    })
    const size = fs.statSync(part).size
    if (info.assetSize && size !== info.assetSize) {
      throw new Error('The download was incomplete. Check your connection and try again.')
    }
    fs.rmSync(dest, { force: true })
    fs.renameSync(part, dest)
    downloadedFile = dest
    return publish({ phase: 'ready', percent: 100, received: size, total: size })
  } catch (error) {
    fs.rmSync(part, { force: true })
    return publish({ phase: 'error', error: (error as Error).message })
  }
}

export function downloadUpdate(): Promise<UpdateState> {
  if (activeDownload) return activeDownload
  activeDownload = runDownload().finally(() => {
    activeDownload = null
  })
  return activeDownload
}

/**
 * Hands the installer to a detached helper so the launcher can quit first:
 * msiexec cannot replace files that the running app still holds open.
 */
export async function installUpdate(): Promise<UpdateState> {
  const file = downloadedFile
  if (!file || !fs.existsSync(file)) throw new Error('The update has not been downloaded yet.')
  if (!app.isPackaged) throw new Error('Automatic updates only run in an installed copy of Moralta.')
  if (process.platform !== 'win32') {
    throw new Error('Automatic updates are only supported on Windows. Open the release page instead.')
  }
  const executable = process.execPath
  if (!/\.exe$/i.test(executable) || !fs.existsSync(executable)) {
    throw new Error('Could not find the launcher executable to restart it.')
  }
  const pid = process.pid
  const script = path.join(os.tmpdir(), `moralta-update-${Date.now()}.cmd`)
  const lines = [
    '@echo off',
    'setlocal',
    'timeout /t 1 /nobreak >nul',
    ':wait',
    `tasklist /FI "PID eq ${pid}" /NH 2>nul | find "${pid}" >nul`,
    'if not errorlevel 1 (',
    '  timeout /t 1 /nobreak >nul',
    '  goto wait',
    ')',
    `msiexec /i "${file}" /passive /norestart`,
    `start "" "${executable}"`,
    'del "%~f0"',
    ''
  ]
  fs.writeFileSync(script, lines.join('\r\n'), 'utf8')
  publish({ phase: 'installing' })
  const child = spawn('cmd.exe', ['/c', script], { detached: true, stdio: 'ignore', windowsHide: true })
  child.unref()
  setTimeout(() => app.quit(), 400)
  return updateState()
}

export async function openReleasePage(): Promise<void> {
  await shell.openExternal(state.info?.releaseUrl ?? RELEASES_PAGE)
}

/** Background check on start-up: download in advance, install when the user asks. */
export function startUpdateChecks(): void {
  setTimeout(() => {
    if (!app.isPackaged) return
    let enabled = true
    try {
      enabled = getSettings().autoUpdateCheck !== false
    } catch {
      /* settings are not loadable yet; fall back to checking */
    }
    if (!enabled) return
    void (async () => {
      const result = await checkForUpdates()
      if (result.phase === 'available') await downloadUpdate()
    })().catch(() => undefined)
  }, 6000)
}
