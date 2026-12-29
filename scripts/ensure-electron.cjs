#!/usr/bin/env node
/**
 * Self-healing guard for the Electron binary.
 *
 * `npm install` can finish "successfully" while Electron's postinstall
 * binary download silently didn't complete (interrupted install, antivirus,
 * slow network, --ignore-scripts). The failure only surfaces later as the
 * cryptic `Error: Electron uninstall` from electron-vite's getElectronPath.
 *
 * This script checks that node_modules/electron/path.txt exists and the
 * binary it names is really on disk. If not, it runs Electron's own
 * install.js once and re-checks. If the binary is still missing it prints
 * concrete recovery steps and exits non-zero.
 *
 * Wired into package.json as `postinstall`, prepended to `dev`, and exposed
 * as `npm run setup` for manual repair. Fast no-op when Electron is fine,
 * so CI / release builds are unaffected.
 */
const fs = require('node:fs')
const path = require('node:path')
const { spawnSync } = require('node:child_process')

const MIRROR_HINT = 'https://npmmirror.com/mirrors/electron/'

/**
 * Inspect an electron package directory.
 * Returns { ok: true, binary } or { ok: false, reason } where reason is
 * 'missing-package' | 'missing-path-txt' | 'missing-binary'.
 * electron's index.js reads path.txt and resolves dist/<contents>.
 */
function checkElectron(electronDir) {
  if (!fs.existsSync(path.join(electronDir, 'package.json'))) {
    return { ok: false, reason: 'missing-package' }
  }
  const pathTxt = path.join(electronDir, 'path.txt')
  if (!fs.existsSync(pathTxt)) {
    return { ok: false, reason: 'missing-path-txt' }
  }
  const relative = fs.readFileSync(pathTxt, 'utf8').trim()
  if (!relative) {
    return { ok: false, reason: 'missing-path-txt' }
  }
  const binary = path.join(electronDir, 'dist', relative)
  if (!fs.existsSync(binary)) {
    return { ok: false, reason: 'missing-binary', binary }
  }
  return { ok: true, binary }
}

function recoverySteps() {
  return [
    '',
    'Electron binary is still missing. Try, in order:',
    '  1. npm rebuild electron',
    '  2. Delete node_modules/electron, then run: npm install',
    '     (PowerShell: Remove-Item -Recurse -Force node_modules\\electron)',
    '  3. Check antivirus / firewall — it may be blocking the download',
    '     or quarantining electron.exe after extraction.',
    '  4. Slow or blocked network? Use a mirror, then reinstall:',
    `       ELECTRON_MIRROR=${MIRROR_HINT} npm install`,
    '     (PowerShell: $env:ELECTRON_MIRROR="' + MIRROR_HINT + '"; npm install)',
    '',
  ].join('\n')
}

/**
 * Ensure the Electron binary exists under <rootDir>/node_modules/electron.
 * `runInstall` is injectable for tests; by default it runs electron's
 * install.js with inherited stdio (ELECTRON_MIRROR passes through env).
 * Returns { ok, repaired?, reason? }.
 */
function ensureElectron(rootDir, runInstall) {
  const electronDir = path.join(rootDir, 'node_modules', 'electron')
  const first = checkElectron(electronDir)
  if (first.ok) return { ok: true, repaired: false }

  if (first.reason === 'missing-package') {
    // Dependencies not installed at all; install.js isn't there to run.
    return { ok: false, reason: first.reason }
  }

  const install =
    runInstall ??
    (() => {
      const result = spawnSync(
        process.execPath,
        [path.join(electronDir, 'install.js')],
        { stdio: 'inherit', env: process.env }
      )
      return result.status === 0
    })

  install()
  const second = checkElectron(electronDir)
  if (second.ok) return { ok: true, repaired: true }
  return { ok: false, reason: second.reason }
}

function main() {
  const rootDir = path.join(__dirname, '..')
  const result = ensureElectron(rootDir)
  if (result.ok) {
    if (result.repaired) {
      console.log('[ensure-electron] Electron binary repaired.')
    }
    return 0
  }
  if (result.reason === 'missing-package') {
    console.error(
      '[ensure-electron] node_modules/electron not found — run `npm install` first.'
    )
  } else {
    console.error(
      '[ensure-electron] Electron binary missing (this is the "Error: Electron uninstall" cause).'
    )
    console.error(recoverySteps())
  }
  return 1
}

if (require.main === module) {
  process.exit(main())
}

module.exports = { checkElectron, ensureElectron, recoverySteps, MIRROR_HINT }
