import { createHash, timingSafeEqual } from 'node:crypto'
import fs from 'node:fs'

/**
 * Trust boundary for self-updates.
 *
 * Everything in a GitHub release response is remote data, yet the updater
 * turns it into a file path on disk, a download URL, a URL handed to the OS
 * (`shell.openExternal`) and lines inside a `.cmd` script that runs
 * `msiexec`. Before this guard existed:
 *
 * - `assetName` was only checked for a `.msi` suffix, so a name like
 *   `../../evil.msi` escaped the update folder via `path.join`, and a name
 *   containing `"` broke out of the quoted `msiexec /i "..."` line in the
 *   install script (arbitrary command execution when the user clicked
 *   Install).
 * - `assetUrl` could point at any HTTPS host and redirects were followed
 *   anywhere, so the "update" MSI did not have to come from this repository
 *   at all; only its byte size was compared afterwards.
 * - `releaseUrl` was passed to `shell.openExternal` unchecked, which will
 *   happily launch non-web protocol handlers.
 *
 * The helpers here are pure (no Electron) so they can be unit-tested, and
 * `updater.ts` re-checks them at download/install time as well as when the
 * release info is first parsed.
 */

/** Hosts GitHub serves release-asset downloads from (initial URL + redirects). */
const DOWNLOAD_HOSTS = new Set([
  'github.com',
  'release-assets.githubusercontent.com',
  'objects.githubusercontent.com'
])

const WINDOWS_RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i

/**
 * A release asset name that is safe to use as a plain file name inside the
 * update folder and inside a quoted batch-file line, or null.
 *
 * Rejects path separators and traversal, quotes and `%VAR%` expansion (both
 * break out of / expand inside a quoted `.cmd` line), other Windows-illegal
 * characters, control characters, reserved device names and anything that
 * is not a `.msi` with a real stem.
 */
export function safeAssetName(name: unknown): string | null {
  if (typeof name !== 'string') return null
  if (name.length === 0 || name.length > 255) return null
  if (name !== name.trim() || name.endsWith('.')) return null
  // eslint-disable-next-line no-control-regex
  if (/[\\/:*?"<>|%\u0000-\u001f\u007f]/.test(name)) return null
  if (!/\.msi$/i.test(name)) return null
  if (name.slice(0, -4).trim().length === 0) return null
  if (WINDOWS_RESERVED.test(name)) return null
  return name
}

function parseHttpsUrl(value: unknown): URL | null {
  if (typeof value !== 'string' || value.length === 0) return null
  let url: URL
  try {
    url = new URL(value)
  } catch {
    return null
  }
  if (url.protocol !== 'https:') return null
  if (url.username || url.password) return null
  if (url.port && url.port !== '443') return null
  return url
}

/**
 * The canonical browser download URL for a release asset of `repo`
 * (`owner/name`): `https://github.com/<repo>/releases/download/<tag>/<asset>`.
 * When `assetName` is given, the URL's final segment must be exactly it.
 */
export function isTrustedAssetUrl(value: unknown, repo: string, assetName?: string): boolean {
  const url = parseHttpsUrl(value)
  if (!url || url.hostname.toLowerCase() !== 'github.com') return false
  if (url.search || url.hash) return false
  const segments = url.pathname.split('/').filter((part) => part.length > 0)
  const [owner, name] = repo.split('/')
  if (segments.length !== 6) return false
  if (segments[0].toLowerCase() !== owner.toLowerCase()) return false
  if (segments[1].toLowerCase() !== name.toLowerCase()) return false
  if (segments[2] !== 'releases' || segments[3] !== 'download') return false
  let fileSegment: string
  try {
    fileSegment = decodeURIComponent(segments[5])
  } catch {
    return false
  }
  if (safeAssetName(fileSegment) === null) return false
  if (assetName !== undefined && fileSegment !== assetName) return false
  return true
}

/**
 * A URL that may be handed to `shell.openExternal` as "the release page":
 * HTTPS on github.com, inside this repository's releases area.
 */
export function isTrustedReleaseUrl(value: unknown, repo: string): boolean {
  const url = parseHttpsUrl(value)
  if (!url || url.hostname.toLowerCase() !== 'github.com') return false
  const segments = url.pathname.split('/').filter((part) => part.length > 0)
  const [owner, name] = repo.split('/')
  if (segments.length < 3) return false
  if (segments[0].toLowerCase() !== owner.toLowerCase()) return false
  if (segments[1].toLowerCase() !== name.toLowerCase()) return false
  return segments[2] === 'releases'
}

/**
 * One hop of the asset download: the first request must be the trusted
 * asset URL (checked by the caller); redirects may only go to the hosts
 * GitHub serves release assets from, over HTTPS. Signed redirect URLs carry
 * a query string, so unlike the asset URL itself that is allowed here.
 */
export function isTrustedDownloadRedirect(value: unknown): boolean {
  const url = parseHttpsUrl(value)
  if (!url) return false
  return DOWNLOAD_HOSTS.has(url.hostname.toLowerCase())
}

/** `sha256:<64 hex>` (the GitHub asset digest format) -> lowercase hex, or null. */
export function parseSha256Digest(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const match = /^sha256:([0-9a-f]{64})$/i.exec(value.trim())
  return match ? match[1].toLowerCase() : null
}

export interface ReleaseAssetLike {
  name?: unknown
  size?: unknown
  browser_download_url?: unknown
  digest?: unknown
}

export interface TrustedUpdateAsset {
  name: string
  size: number
  url: string
  /** Lowercase hex SHA-256 from the GitHub asset digest. Always present:
   *  an asset without a digest is never trusted (see pickUpdateAsset). */
  sha256: string
}

/**
 * Picks the Windows installer asset from a release, accepting only an asset
 * whose name is a safe `.msi` file name, whose download URL is this repo's
 * canonical asset URL for that name, whose size is a positive integer, and
 * which carries a well-formed SHA-256 digest. A missing digest is refused
 * exactly like a malformed one: GitHub publishes a digest for release
 * assets, so an asset without one has nothing to verify the download
 * against and must not be installed on origin and size alone.
 */
export function pickUpdateAsset(
  assets: readonly ReleaseAssetLike[] | undefined,
  repo: string
): TrustedUpdateAsset | null {
  for (const asset of assets ?? []) {
    const name = safeAssetName(asset?.name)
    if (!name) continue
    const size = asset.size
    if (typeof size !== 'number' || !Number.isSafeInteger(size) || size <= 0) continue
    const url = asset.browser_download_url
    if (typeof url !== 'string' || !isTrustedAssetUrl(url, repo, name)) continue
    const sha256 = parseSha256Digest(asset.digest)
    if (!sha256) continue
    return { name, size, url, sha256 }
  }
  return null
}

/** SHA-256 hex digest of a file, streamed so a large MSI is not loaded whole. */
export function sha256File(file: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256')
    const stream = fs.createReadStream(file)
    stream.on('data', (chunk) => hash.update(chunk as Buffer))
    stream.on('error', reject)
    stream.on('end', () => resolve(hash.digest('hex')))
  })
}

export function digestMatches(actualHex: string, expectedHex: string): boolean {
  const actual = Buffer.from(actualHex.toLowerCase(), 'utf8')
  const expected = Buffer.from(expectedHex.toLowerCase(), 'utf8')
  return actual.length === expected.length && timingSafeEqual(actual, expected)
}

/**
 * A path that can be embedded in a quoted batch-file line: no quote to break
 * out of the quoting, no `%` for variable expansion, no CR/LF to start a new
 * command.
 */
export function isCmdSafePath(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    // eslint-disable-next-line no-control-regex
    !/["%\u0000-\u001f\u007f]/.test(value)
  )
}

/**
 * The detached helper script that waits for the launcher to exit, runs the
 * MSI and relaunches. Throws instead of emitting a script if either path
 * could break out of its quoted line or the pid is not a plain integer.
 */
export function buildInstallScript(installer: string, executable: string, pid: number): string {
  if (!isCmdSafePath(installer)) throw new Error('Refusing to install from an unsafe file path.')
  if (!isCmdSafePath(executable)) throw new Error('Refusing to relaunch from an unsafe file path.')
  if (!Number.isSafeInteger(pid) || pid <= 0) throw new Error('Refusing to wait on an invalid process id.')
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
    `msiexec /i "${installer}" /passive /norestart`,
    `start "" "${executable}"`,
    'del "%~f0"',
    ''
  ]
  return lines.join('\r\n')
}
