import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import AdmZip from 'adm-zip'

// Safe zip extraction for world/mod backup restore and world import.
//
// Previously these flows called adm-zip's extractAllTo() directly, and the
// restore flows deleted the existing world/mods folder *before* extracting:
// a corrupt or hostile archive destroyed the current data and then failed.
// adm-zip happens to flatten "../" names today, but that is library
// behaviour we should not silently rely on, and it imposes no limits on
// entry count or uncompressed size (zip bombs).
//
// Here every entry is validated before anything is written, extraction goes
// to a staging folder, and the target is only swapped in after the whole
// archive extracted cleanly. On any failure the existing target is untouched.

export interface ZipEntryMeta {
  entryName: string
  isDirectory: boolean
  header: { size: number }
  attr?: number
}

export interface ExtractLimits {
  maxEntries?: number
  maxTotalBytes?: number
  maxEntryBytes?: number
}

// Generous sanity caps: real worlds/mod folders can be several GB, but an
// archive claiming more than this is treated as hostile or corrupt.
export const DEFAULT_LIMITS: Required<ExtractLimits> = {
  maxEntries: 100_000,
  maxTotalBytes: 16 * 1024 * 1024 * 1024,
  maxEntryBytes: 8 * 1024 * 1024 * 1024
}

const UNIX_SYMLINK = 0o120000
const UNIX_FILE_TYPE_MASK = 0o170000

/** Returns a problem description, or null when the entry name is safe. */
export function entryNameProblem(entryName: string): string | null {
  if (!entryName) return 'empty entry name'
  if (entryName.includes('\0')) return 'entry name contains a NUL byte'
  // Zip names use forward slashes; a backslash is a path separator on
  // Windows, so treat it as one here too.
  const normalized = entryName.replace(/\\/g, '/')
  if (normalized.startsWith('/')) return 'absolute entry path'
  if (/^[a-zA-Z]:/.test(normalized)) return 'entry path has a drive letter'
  for (const segment of normalized.split('/')) {
    if (segment === '..') return 'entry path escapes the target folder'
  }
  return null
}

export function validateZipEntries(entries: ZipEntryMeta[], limits: ExtractLimits = {}): void {
  const maxEntries = limits.maxEntries ?? DEFAULT_LIMITS.maxEntries
  const maxTotalBytes = limits.maxTotalBytes ?? DEFAULT_LIMITS.maxTotalBytes
  const maxEntryBytes = limits.maxEntryBytes ?? DEFAULT_LIMITS.maxEntryBytes
  if (entries.length > maxEntries) {
    throw new Error(`Archive has too many entries (${entries.length} > ${maxEntries}). Refusing to extract.`)
  }
  let total = 0
  for (const entry of entries) {
    const problem = entryNameProblem(entry.entryName)
    if (problem) {
      throw new Error(`Unsafe archive entry "${entry.entryName}": ${problem}. Refusing to extract.`)
    }
    const unixMode = (entry.attr ?? 0) >>> 16
    if ((unixMode & UNIX_FILE_TYPE_MASK) === UNIX_SYMLINK) {
      throw new Error(`Archive entry "${entry.entryName}" is a symbolic link. Refusing to extract.`)
    }
    if (entry.isDirectory) continue
    const size = entry.header?.size
    if (!Number.isFinite(size) || size < 0) {
      throw new Error(`Archive entry "${entry.entryName}" has an invalid size. Refusing to extract.`)
    }
    if (size > maxEntryBytes) {
      throw new Error(`Archive entry "${entry.entryName}" is too large (${size} bytes). Refusing to extract.`)
    }
    total += size
    if (total > maxTotalBytes) {
      throw new Error(`Archive expands to more than ${maxTotalBytes} bytes. Refusing to extract.`)
    }
  }
}

/**
 * Extracts a zip into targetDir (created if needed) after validating every
 * entry. Entry names are confined to targetDir; nothing is written when
 * validation fails.
 */
export function extractZipSafely(zipPath: string, targetDir: string, limits: ExtractLimits = {}): void {
  const zip = new AdmZip(zipPath)
  const entries = zip.getEntries()
  validateZipEntries(entries, limits)
  const root = path.resolve(targetDir)
  fs.mkdirSync(root, { recursive: true })
  for (const entry of entries) {
    const dest = path.resolve(root, entry.entryName.replace(/\\/g, '/'))
    if (dest !== root && !dest.startsWith(root + path.sep)) {
      throw new Error(`Unsafe archive entry "${entry.entryName}": escapes the target folder.`)
    }
    if (entry.isDirectory) {
      fs.mkdirSync(dest, { recursive: true })
      continue
    }
    fs.mkdirSync(path.dirname(dest), { recursive: true })
    const data = entry.getData()
    if (data.length !== entry.header.size) {
      throw new Error(
        `Archive entry "${entry.entryName}" is corrupt (expected ${entry.header.size} bytes, got ${data.length}).`
      )
    }
    fs.writeFileSync(dest, data)
  }
}

/**
 * Replaces targetDir with the contents of a zip archive. Extraction happens
 * in a staging folder beside the target; the existing target is removed only
 * after the archive has extracted completely, so a bad archive leaves the
 * current data exactly as it was.
 */
export function replaceDirFromZip(zipPath: string, targetDir: string, limits: ExtractLimits = {}): void {
  const parent = path.dirname(path.resolve(targetDir))
  fs.mkdirSync(parent, { recursive: true })
  const staging = path.join(parent, `.moralta-restore-${crypto.randomUUID()}`)
  try {
    extractZipSafely(zipPath, staging, limits)
    fs.rmSync(targetDir, { recursive: true, force: true })
    fs.renameSync(staging, targetDir)
  } catch (error) {
    fs.rmSync(staging, { recursive: true, force: true })
    throw error
  }
}
