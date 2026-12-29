// Safe zip extraction rules (src/main/lib/archive.ts).
// Run with: npm test   (needs Node 22.6+ for TypeScript type stripping)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import AdmZip from 'adm-zip'
import {
  entryNameProblem,
  extractZipSafely,
  replaceDirFromZip,
  validateZipEntries
} from '../src/main/lib/archive.ts'

function tmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'moralta-archive-'))
}

function writeZip(dir, entries) {
  const zip = new AdmZip()
  for (const [name, data] of entries) zip.addFile(name, Buffer.from(data))
  const file = path.join(dir, 'archive.zip')
  zip.writeZip(file)
  return file
}

// adm-zip normalizes "../" away when writing, so craft a hostile archive by
// patching a same-length placeholder name in the written bytes.
function writeTraversalZip(dir, extraEntries = []) {
  const file = writeZip(dir, [...extraEntries, ['XXXevil.txt', 'evil']])
  const bytes = fs.readFileSync(file)
  const placeholder = Buffer.from('XXXevil.txt')
  const hostile = Buffer.from('../evil.txt')
  let index = bytes.indexOf(placeholder)
  assert.notEqual(index, -1, 'placeholder entry name present')
  while (index !== -1) {
    hostile.copy(bytes, index)
    index = bytes.indexOf(placeholder, index + hostile.length)
  }
  fs.writeFileSync(file, bytes)
  return file
}

test('entry names that escape or are absolute are refused', () => {
  assert.equal(entryNameProblem('level.dat'), null)
  assert.equal(entryNameProblem('region/r.0.0.mca'), null)
  assert.match(entryNameProblem('../evil.txt'), /escapes/)
  assert.match(entryNameProblem('a/../../evil.txt'), /escapes/)
  assert.match(entryNameProblem('..\\evil.txt'), /escapes/)
  assert.match(entryNameProblem('/etc/passwd'), /absolute/)
  assert.match(entryNameProblem('C:/Windows/evil.dll'), /drive/)
  assert.match(entryNameProblem('C:\\Windows\\evil.dll'), /drive/)
  assert.match(entryNameProblem(''), /empty/)
})

test('validation refuses symlink entries and oversized archives', () => {
  const file = (entryName, size, attr = 0) => ({ entryName, isDirectory: false, header: { size }, attr })
  assert.throws(() => validateZipEntries([file('link', 4, 0o120777 << 16)]), /symbolic link/)
  assert.throws(() => validateZipEntries([file('a', 1), file('b', 1)], { maxEntries: 1 }), /too many entries/)
  assert.throws(() => validateZipEntries([file('big', 100)], { maxEntryBytes: 10 }), /too large/)
  assert.throws(
    () => validateZipEntries([file('a', 60), file('b', 60)], { maxTotalBytes: 100 }),
    /expands to more/
  )
  assert.doesNotThrow(() => validateZipEntries([file('mods/example.jar', 1024)]))
})

test('a normal archive extracts with folders intact', () => {
  const dir = tmpDir()
  const zip = writeZip(dir, [
    ['level.dat', 'level'],
    ['region/r.0.0.mca', 'chunk']
  ])
  const target = path.join(dir, 'world')
  extractZipSafely(zip, target)
  assert.equal(fs.readFileSync(path.join(target, 'level.dat'), 'utf8'), 'level')
  assert.equal(fs.readFileSync(path.join(target, 'region', 'r.0.0.mca'), 'utf8'), 'chunk')
})

test('a traversal archive writes nothing, inside or outside the target', () => {
  const dir = tmpDir()
  const zip = writeTraversalZip(dir, [['good.txt', 'good']])
  const target = path.join(dir, 'world')
  assert.throws(() => extractZipSafely(zip, target), /Unsafe archive entry/)
  assert.equal(fs.existsSync(path.join(dir, 'evil.txt')), false)
  assert.equal(fs.existsSync(path.join(target, 'good.txt')), false, 'validation happens before any write')
})

test('replaceDirFromZip swaps contents only after a clean extraction', () => {
  const dir = tmpDir()
  const target = path.join(dir, 'mods')
  fs.mkdirSync(target)
  fs.writeFileSync(path.join(target, 'old.jar'), 'old')
  const zip = writeZip(dir, [['new.jar', 'new']])
  replaceDirFromZip(zip, target)
  assert.equal(fs.existsSync(path.join(target, 'old.jar')), false)
  assert.equal(fs.readFileSync(path.join(target, 'new.jar'), 'utf8'), 'new')
})

test('a bad archive leaves the existing target untouched', () => {
  const dir = tmpDir()
  const target = path.join(dir, 'world')
  fs.mkdirSync(target)
  fs.writeFileSync(path.join(target, 'level.dat'), 'precious')
  const zip = writeTraversalZip(dir)
  assert.throws(() => replaceDirFromZip(zip, target), /Unsafe archive entry/)
  assert.equal(fs.readFileSync(path.join(target, 'level.dat'), 'utf8'), 'precious')
  const leftovers = fs.readdirSync(dir).filter((name) => name.startsWith('.moralta-restore-'))
  assert.deepEqual(leftovers, [], 'staging folder is cleaned up')
})

test('a corrupt archive leaves the existing target untouched', () => {
  const dir = tmpDir()
  const target = path.join(dir, 'world')
  fs.mkdirSync(target)
  fs.writeFileSync(path.join(target, 'level.dat'), 'precious')
  const zip = path.join(dir, 'corrupt.zip')
  fs.writeFileSync(zip, 'this is not a zip')
  assert.throws(() => replaceDirFromZip(zip, target))
  assert.equal(fs.readFileSync(path.join(target, 'level.dat'), 'utf8'), 'precious')
})
