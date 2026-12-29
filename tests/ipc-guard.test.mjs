// Renderer trust-boundary rules (src/shared/ipc-guard.ts).
// Run with: npm test   (needs Node 22.6+ for TypeScript type stripping)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { IPC_CHANNELS, isAllowedIpcChannel, isAppPageUrl, navigationDecision } from '../src/shared/ipc-guard.ts'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')

test('allowlist matches the channels registered in ipc.ts exactly', () => {
  const ipcSource = fs.readFileSync(path.join(root, 'src/main/ipc.ts'), 'utf8')
  const registered = [...ipcSource.matchAll(/handle\('([a-zA-Z:]+)'/g)].map((m) => m[1]).sort()
  assert.deepEqual([...IPC_CHANNELS].sort(), registered)
})

test('every channel the renderer calls is allowlisted', () => {
  const apiSource = fs.readFileSync(path.join(root, 'src/renderer/lib/api.ts'), 'utf8')
  const called = new Set([...apiSource.matchAll(/call(?:<[^>]*>)?\('([a-zA-Z:]+)'/g)].map((m) => m[1]))
  assert.ok(called.size > 100, 'expected the renderer API surface to be large')
  for (const channel of called) {
    assert.ok(isAllowedIpcChannel(channel), `${channel} called by renderer but not allowlisted`)
  }
})

test('unknown and malformed channels are refused', () => {
  assert.equal(isAllowedIpcChannel('launch:start'), true)
  assert.equal(isAllowedIpcChannel('shell:exec'), false)
  assert.equal(isAllowedIpcChannel(''), false)
  assert.equal(isAllowedIpcChannel(undefined), false)
  assert.equal(isAllowedIpcChannel(42), false)
  assert.equal(isAllowedIpcChannel('launch:start '), false)
})

test('only the launcher page counts as the app page', () => {
  assert.equal(isAppPageUrl('file:///C:/Users/x/AppData/Local/Moralta/out/renderer/index.html'), true)
  assert.equal(isAppPageUrl('file:///home/x/moralta/out/renderer/index.html#/instances'), true)
  assert.equal(isAppPageUrl('file:///etc/passwd'), false)
  assert.equal(isAppPageUrl('file:///home/x/evil/renderer/index.html.evil'), false)
  assert.equal(isAppPageUrl('https://evil.example/renderer/index.html'), false)
  assert.equal(isAppPageUrl('not a url'), false)
  assert.equal(isAppPageUrl('http://localhost:5173/', 'http://localhost:5173/'), true)
  assert.equal(isAppPageUrl('http://localhost:5173.evil.example/', 'http://localhost:5173/'), false)
  assert.equal(isAppPageUrl('http://localhost:5173/'), false)
})

test('navigation: app page stays, web links go external, the rest is blocked', () => {
  const dev = 'http://localhost:5173/'
  assert.equal(navigationDecision('file:///app/out/renderer/index.html'), 'allow')
  assert.equal(navigationDecision('http://localhost:5173/instances', dev), 'allow')
  assert.equal(navigationDecision('https://modrinth.com/mod/sodium'), 'external')
  assert.equal(navigationDecision('http://example.com'), 'external')
  assert.equal(navigationDecision('file:///C:/Windows/System32/calc.exe'), 'block')
  assert.equal(navigationDecision('ms-msdt:/id'), 'block')
  assert.equal(navigationDecision('data:text/html,<script>1</script>'), 'block')
  assert.equal(navigationDecision('javascript:alert(1)'), 'block')
})
