// Self-update trust boundary (src/main/lib/update-guard.ts).
// Run with: npm test   (needs Node 22.6+ for TypeScript type stripping)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  buildInstallScript,
  digestMatches,
  isCmdSafePath,
  isTrustedAssetUrl,
  isTrustedDownloadRedirect,
  isTrustedReleaseUrl,
  parseSha256Digest,
  pickUpdateAsset,
  safeAssetName,
  sha256File
} from '../src/main/lib/update-guard.ts'

const REPO = 'Satvik374/Moralta-MC-Launcher'
const ASSET = 'Moralta-1.4.0.msi'
const ASSET_URL = `https://github.com/${REPO}/releases/download/v1.4.0/${ASSET}`
const DIGEST = `sha256:${'a'.repeat(64)}`

test('safe asset names are plain .msi file names', () => {
  assert.equal(safeAssetName(ASSET), ASSET)
  assert.equal(safeAssetName('Moralta Setup (x64).MSI'), 'Moralta Setup (x64).MSI')
  // Traversal / separators: previously escaped the update folder via path.join.
  assert.equal(safeAssetName('../../evil.msi'), null)
  assert.equal(safeAssetName('..\\..\\evil.msi'), null)
  assert.equal(safeAssetName('sub/evil.msi'), null)
  assert.equal(safeAssetName('/tmp/evil.msi'), null)
  // Batch-file breakouts.
  assert.equal(safeAssetName('x" & calc & ".msi'), null)
  assert.equal(safeAssetName('%PATH%.msi'), null)
  assert.equal(safeAssetName('evil.msi\r\ncalc'), null)
  // Not an installer, no stem, reserved device, junk types.
  assert.equal(safeAssetName('evil.exe'), null)
  assert.equal(safeAssetName('evil.msi.exe'), null)
  assert.equal(safeAssetName('.msi'), null)
  assert.equal(safeAssetName('CON.msi'), null)
  assert.equal(safeAssetName(''), null)
  assert.equal(safeAssetName(undefined), null)
  assert.equal(safeAssetName(42), null)
})

test('asset URLs must be this repo\'s canonical GitHub download URL', () => {
  assert.equal(isTrustedAssetUrl(ASSET_URL, REPO, ASSET), true)
  assert.equal(isTrustedAssetUrl(ASSET_URL, REPO), true)
  // Any other host, even HTTPS, is not this repo's release.
  assert.equal(
    isTrustedAssetUrl(`https://evil.example/${REPO}/releases/download/v1.4.0/${ASSET}`, REPO, ASSET),
    false
  )
  assert.equal(isTrustedAssetUrl(ASSET_URL.replace('https:', 'http:'), REPO, ASSET), false)
  // Another repo / owner, or a name that does not match the asset.
  assert.equal(
    isTrustedAssetUrl(`https://github.com/attacker/Moralta-MC-Launcher/releases/download/v1/${ASSET}`, REPO, ASSET),
    false
  )
  assert.equal(isTrustedAssetUrl(ASSET_URL, REPO, 'Other.msi'), false)
  // Credentials, odd ports, query strings and non-download paths.
  assert.equal(isTrustedAssetUrl(`https://user@github.com/${REPO}/releases/download/v1.4.0/${ASSET}`, REPO), false)
  assert.equal(isTrustedAssetUrl(`${ASSET_URL}?token=x`, REPO), false)
  assert.equal(isTrustedAssetUrl(`https://github.com/${REPO}/releases/tag/v1.4.0`, REPO), false)
  assert.equal(isTrustedAssetUrl('not a url', REPO), false)
  assert.equal(isTrustedAssetUrl(undefined, REPO), false)
})

test('release page URLs handed to the OS must be this repo on github.com', () => {
  assert.equal(isTrustedReleaseUrl(`https://github.com/${REPO}/releases/tag/v1.4.0`, REPO), true)
  assert.equal(isTrustedReleaseUrl(`https://github.com/${REPO}/releases/latest`, REPO), true)
  // Protocol handlers and other sites must never reach shell.openExternal.
  assert.equal(isTrustedReleaseUrl('file:///etc/passwd', REPO), false)
  assert.equal(isTrustedReleaseUrl('ms-msdt:/id', REPO), false)
  assert.equal(isTrustedReleaseUrl('https://evil.example/releases/tag/v1', REPO), false)
  assert.equal(isTrustedReleaseUrl(`https://github.com/attacker/repo/releases/tag/v1`, REPO), false)
  assert.equal(isTrustedReleaseUrl(`https://github.com/${REPO}/issues/1`, REPO), false)
})

test('download redirects stay on GitHub asset hosts over HTTPS', () => {
  assert.equal(isTrustedDownloadRedirect(ASSET_URL), true)
  assert.equal(
    isTrustedDownloadRedirect('https://release-assets.githubusercontent.com/github-production-release-asset/1/x?sig=abc'),
    true
  )
  assert.equal(isTrustedDownloadRedirect('https://objects.githubusercontent.com/x?sig=abc'), true)
  assert.equal(isTrustedDownloadRedirect('https://evil.example/x.msi'), false)
  assert.equal(isTrustedDownloadRedirect('http://objects.githubusercontent.com/x'), false)
  assert.equal(isTrustedDownloadRedirect('https://github.com.evil.example/x'), false)
})

test('pickUpdateAsset only accepts a trustworthy installer asset', () => {
  const good = { name: ASSET, size: 12345, browser_download_url: ASSET_URL, digest: DIGEST }
  assert.deepEqual(pickUpdateAsset([good], REPO), {
    name: ASSET,
    size: 12345,
    url: ASSET_URL,
    sha256: 'a'.repeat(64)
  })
  // No digest, no installer: origin + size alone never suffice, because
  // there would be nothing to verify the downloaded bytes against.
  const { digest: _d, ...noDigest } = good
  assert.equal(pickUpdateAsset([noDigest], REPO), null)
  assert.equal(pickUpdateAsset([{ ...good, digest: '' }], REPO), null)
  assert.equal(pickUpdateAsset([{ ...good, digest: null }], REPO), null)
  // Hostile or broken assets are skipped, not downloaded.
  assert.equal(pickUpdateAsset([{ ...good, name: '../../evil.msi' }], REPO), null)
  assert.equal(pickUpdateAsset([{ ...good, browser_download_url: 'https://evil.example/x.msi' }], REPO), null)
  assert.equal(pickUpdateAsset([{ ...good, size: 0 }], REPO), null)
  assert.equal(pickUpdateAsset([{ ...good, size: '12345' }], REPO), null)
  assert.equal(pickUpdateAsset([{ ...good, digest: 'sha256:not-hex' }], REPO), null)
  assert.equal(pickUpdateAsset([{ ...good, digest: 'md5:' + 'a'.repeat(32) }], REPO), null)
  assert.equal(pickUpdateAsset([], REPO), null)
  assert.equal(pickUpdateAsset(undefined, REPO), null)
  // A bad first .msi does not hide a good second one.
  assert.equal(pickUpdateAsset([{ ...good, name: 'x" & calc & ".msi' }, good], REPO).name, ASSET)
})

test('sha256 digest parsing and file verification', async () => {
  assert.equal(parseSha256Digest(DIGEST), 'a'.repeat(64))
  assert.equal(parseSha256Digest(`SHA256:${'A'.repeat(64)}`), 'a'.repeat(64))
  assert.equal(parseSha256Digest('a'.repeat(64)), null)
  assert.equal(parseSha256Digest('sha256:xyz'), null)
  assert.equal(parseSha256Digest(undefined), null)

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'moralta-update-'))
  const file = path.join(dir, ASSET)
  fs.writeFileSync(file, 'fake installer bytes')
  const expected = createHash('sha256').update('fake installer bytes').digest('hex')
  assert.equal(await sha256File(file), expected)
  assert.equal(digestMatches(expected, expected), true)
  assert.equal(digestMatches(expected, 'b'.repeat(64)), false)
  assert.equal(digestMatches(expected, 'short'), false)
})

test('install script cannot be broken out of by a crafted path', () => {
  const script = buildInstallScript('C:\\Users\\x\\AppData\\Local\\Temp\\moralta-update\\Moralta-1.4.0.msi', 'C:\\Program Files\\Moralta\\Moralta.exe', 1234)
  assert.match(script, /msiexec \/i "C:\\Users\\x\\.*Moralta-1\.4\.0\.msi" \/passive \/norestart/)
  assert.match(script, /PID eq 1234/)
  // Quote, %VAR% and newline injection, and a non-integer pid, all refuse.
  assert.throws(() => buildInstallScript('C:\\tmp\\x" & calc & ".msi', 'C:\\Moralta.exe', 1), /unsafe/)
  assert.throws(() => buildInstallScript('C:\\tmp\\%PATH%.msi', 'C:\\Moralta.exe', 1), /unsafe/)
  assert.throws(() => buildInstallScript('C:\\tmp\\x.msi\r\ncalc', 'C:\\Moralta.exe', 1), /unsafe/)
  assert.throws(() => buildInstallScript('C:\\tmp\\x.msi', 'C:\\" & calc & ".exe', 1), /unsafe/)
  assert.throws(() => buildInstallScript('C:\\tmp\\x.msi', 'C:\\Moralta.exe', '1 & calc'), /process id/)
  assert.equal(isCmdSafePath('C:\\Program Files\\Moralta\\Moralta.exe'), true)
  assert.equal(isCmdSafePath(''), false)
})
