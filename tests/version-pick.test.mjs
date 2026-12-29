// Version selection rules (src/main/lib/version-pick.ts).
// Run with: npm test   (needs Node 22.6+ for TypeScript type stripping)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isVersionAgnosticProjectType, orderVersions, pickVersion } from '../src/main/lib/version-pick.ts'

const instance = { mcVersion: '1.21.4', loader: 'fabric' }
const v = (id, game_versions, loaders, date_published) => ({ id, game_versions, loaders, date_published })

test('shader with no build for the instance version still downloads (newest build)', () => {
  const versions = [
    v('old', ['1.20.1'], ['iris'], '2024-01-01'),
    v('new', ['1.21.1'], ['iris', 'optifine'], '2025-06-01')
  ]
  assert.equal(pickVersion(versions, instance, 'shader').id, 'new')
})

test('shader prefers a build tagged for the instance version over a newer untagged one', () => {
  const versions = [
    v('exact', ['1.21.4'], ['iris'], '2025-01-01'),
    v('newer-other', ['1.21.1'], ['iris'], '2025-06-01')
  ]
  assert.equal(pickVersion(versions, instance, 'shader').id, 'exact')
})

test('shader loader preference: fabric instance prefers iris build over newer optifine-only', () => {
  const versions = [
    v('iris-build', ['1.21.1'], ['iris'], '2025-01-01'),
    v('optifine-build', ['1.21.1'], ['optifine'], '2025-06-01')
  ]
  assert.equal(pickVersion(versions, instance, 'shader').id, 'iris-build')
  assert.equal(
    pickVersion(versions, { mcVersion: '1.21.4', loader: 'forge' }, 'shader').id,
    'optifine-build'
  )
})

test('shader with no iris/optifine tags at all still downloads', () => {
  const versions = [v('plain', [], [], '2025-06-01')]
  assert.equal(pickVersion(versions, instance, 'shader').id, 'plain')
})

test('resource pack falls back to newest build without exact version', () => {
  const versions = [
    v('old', ['1.19'], ['minecraft'], '2023-01-01'),
    v('new', ['1.21'], ['minecraft'], '2025-06-01')
  ]
  assert.equal(pickVersion(versions, instance, 'resourcepack').id, 'new')
})

test('mods stay strict: no build for the instance version means no pick', () => {
  const versions = [v('other', ['1.21.1'], ['fabric'], '2025-06-01')]
  assert.equal(pickVersion(versions, instance, 'mod'), undefined)
})

test('mods prefer matching loader, neoforge accepts forge builds', () => {
  const versions = [
    v('forge-build', ['1.21.4'], ['forge'], '2025-06-01'),
    v('fabric-build', ['1.21.4'], ['fabric'], '2025-01-01')
  ]
  assert.equal(pickVersion(versions, instance, 'mod').id, 'fabric-build')
  assert.equal(
    pickVersion(versions, { mcVersion: '1.21.4', loader: 'neoforge' }, 'mod').id,
    'forge-build'
  )
})

test('empty version list picks nothing for any type', () => {
  assert.equal(pickVersion([], instance, 'shader'), undefined)
  assert.equal(pickVersion([], instance, 'mod'), undefined)
})

test('orderVersions puts exact-version shader builds first, newest first', () => {
  const versions = [
    v('other-new', ['1.21.1'], ['iris'], '2025-06-01'),
    v('exact-old', ['1.21.4'], ['iris'], '2025-01-01'),
    v('exact-new', ['1.21.4'], ['iris'], '2025-03-01')
  ]
  assert.deepEqual(
    orderVersions(versions, '1.21.4', 'shader').map((x) => x.id),
    ['exact-new', 'exact-old', 'other-new']
  )
  // Mods keep API order.
  assert.deepEqual(
    orderVersions(versions, '1.21.4', 'mod').map((x) => x.id),
    ['other-new', 'exact-old', 'exact-new']
  )
})

test('only shader/resourcepack are version-agnostic', () => {
  assert.equal(isVersionAgnosticProjectType('shader'), true)
  assert.equal(isVersionAgnosticProjectType('resourcepack'), true)
  assert.equal(isVersionAgnosticProjectType('mod'), false)
  assert.equal(isVersionAgnosticProjectType(undefined), false)
})
