import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { checkElectron, ensureElectron } = require('../scripts/ensure-electron.cjs')

function fixture({ pathTxt, binary } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ensure-electron-'))
  const electronDir = path.join(root, 'node_modules', 'electron')
  fs.mkdirSync(electronDir, { recursive: true })
  fs.writeFileSync(path.join(electronDir, 'package.json'), '{"name":"electron"}')
  if (pathTxt !== undefined) {
    fs.writeFileSync(path.join(electronDir, 'path.txt'), pathTxt)
  }
  if (binary) {
    const binaryPath = path.join(electronDir, 'dist', binary)
    fs.mkdirSync(path.dirname(binaryPath), { recursive: true })
    fs.writeFileSync(binaryPath, 'fake-binary')
  }
  return { root, electronDir }
}

test('present binary is a no-op and never runs install', () => {
  const { root } = fixture({ pathTxt: 'electron.exe', binary: 'electron.exe' })
  let installs = 0
  const result = ensureElectron(root, () => {
    installs += 1
    return true
  })
  assert.deepEqual(result, { ok: true, repaired: false })
  assert.equal(installs, 0)
})

test('missing path.txt triggers install and repairs', () => {
  const { root, electronDir } = fixture({})
  assert.equal(checkElectron(electronDir).reason, 'missing-path-txt')
  const result = ensureElectron(root, () => {
    fs.mkdirSync(path.join(electronDir, 'dist'), { recursive: true })
    fs.writeFileSync(path.join(electronDir, 'dist', 'electron.exe'), 'fake-binary')
    fs.writeFileSync(path.join(electronDir, 'path.txt'), 'electron.exe')
    return true
  })
  assert.deepEqual(result, { ok: true, repaired: true })
})

test('path.txt pointing at a missing binary is detected and repaired', () => {
  const { root, electronDir } = fixture({ pathTxt: 'electron.exe' })
  assert.equal(checkElectron(electronDir).reason, 'missing-binary')
  const result = ensureElectron(root, () => {
    fs.mkdirSync(path.join(electronDir, 'dist'), { recursive: true })
    fs.writeFileSync(path.join(electronDir, 'dist', 'electron.exe'), 'fake-binary')
    return true
  })
  assert.deepEqual(result, { ok: true, repaired: true })
})

test('still missing after install reports failure', () => {
  const { root } = fixture({})
  const result = ensureElectron(root, () => false)
  assert.equal(result.ok, false)
  assert.equal(result.reason, 'missing-path-txt')
})

test('missing electron package fails without running install', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ensure-electron-'))
  let installs = 0
  const result = ensureElectron(root, () => {
    installs += 1
    return true
  })
  assert.deepEqual(result, { ok: false, reason: 'missing-package' })
  assert.equal(installs, 0)
})

test('macOS-style nested binary path resolves', () => {
  const relative = 'Electron.app/Contents/MacOS/Electron'
  const { root } = fixture({ pathTxt: relative, binary: relative })
  assert.equal(ensureElectron(root, () => false).ok, true)
})
