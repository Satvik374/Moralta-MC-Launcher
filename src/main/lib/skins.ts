import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import AdmZip from 'adm-zip'
import { dirs, ensureDir } from './paths'
import { fetchJson } from './http'
import { accountSecrets, addSkin, getActiveAccountRecord, getInstance, listSkins, removeSkin } from './store'
import { uploadSkin } from './auth'
import type { SkinBrowsePage, SkinBrowseParams, SkinBrowseHit, SkinEntry } from '@shared/types'

const SKIN_API = 'https://mosaicary.com/api/skins'
const SKIN_PAGE_SIZE = 36

interface CatalogueSkin {
  id: string
  name: string
  arms: string
  width: number
  height: number
  legacy: boolean
  png: string
  preview: string
  render: string
  page: string
  author?: string | null
  publisher?: { name?: string } | null
  tags?: string[]
  downloads?: number
}

function pngSizeBuffer(buffer: Buffer): { width: number; height: number } | null {
  if (buffer.length < 24 || buffer.toString('ascii', 1, 4) !== 'PNG') return null
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) }
}

function dataUrl(file: string): string {
  try {
    return `data:image/png;base64,${fs.readFileSync(file).toString('base64')}`
  } catch {
    return ''
  }
}

function pngSize(file: string): { width: number; height: number } | null {
  try {
    return pngSizeBuffer(fs.readFileSync(file))
  } catch {
    return null
  }
}

/** Searches the public Mosaicary catalogue (no account or key required). */
export async function browseSkins(params: SkinBrowseParams): Promise<SkinBrowsePage> {
  const query = new URLSearchParams({
    per: String(SKIN_PAGE_SIZE),
    size: '64',
    page: String(Math.max(1, params.page ?? 1)),
    sort: params.sort ?? 'downloads'
  })
  const search = params.query?.trim()
  if (search) query.set('q', search)
  if (params.model) query.set('arms', params.model)

  const data = await fetchJson<{ skins?: CatalogueSkin[]; total?: number; page?: number; pages?: number }>(
    `${SKIN_API}?${query.toString()}`
  )
  const hits: SkinBrowseHit[] = (data.skins ?? []).map((skin) => ({
    id: skin.id,
    name: skin.name || 'Untitled skin',
    model: skin.arms === 'slim' ? 'slim' : 'classic',
    previewUrl: skin.preview || skin.png,
    renderUrl: skin.render || skin.preview || skin.png,
    downloadUrl: skin.png,
    author: skin.author ?? skin.publisher?.name ?? undefined,
    tags: skin.tags ?? [],
    downloads: skin.downloads ?? 0,
    legacy: skin.legacy,
    pageUrl: skin.page
  }))
  return { hits, total: data.total ?? hits.length, page: data.page ?? 1, pages: data.pages ?? 1 }
}

/** Downloads a catalogue skin into the local library (one-click install). */
export async function installBrowsedSkin(hit: { id: string; name?: string; model?: 'classic' | 'slim' }): Promise<SkinEntry> {
  const id = String(hit.id ?? '').trim()
  if (!/^[A-Za-z0-9]+$/.test(id)) throw new Error('That catalogue entry has an invalid id.')

  const existing = listSkins().find((skin) => skin.sourceId === id)
  if (existing) return { ...existing, dataUrl: dataUrl(existing.file) }

  const res = await fetch(`${SKIN_API}/${id}.png`, {
    headers: { 'User-Agent': 'Moralta/1.0.0 (Minecraft launcher)', Accept: 'image/png' },
    signal: AbortSignal.timeout(30000)
  })
  if (!res.ok) throw new Error(`Skin download failed (${res.status}).`)
  const buffer = Buffer.from(await res.arrayBuffer())
  const size = pngSizeBuffer(buffer)
  if (!size || size.width !== 64 || (size.height !== 64 && size.height !== 32)) {
    throw new Error('That catalogue entry is not a 64×64 or 64×32 Minecraft skin.')
  }

  const skinId = crypto.randomUUID()
  const target = path.join(dirs.skins(), `${skinId}.png`)
  ensureDir(dirs.skins())
  fs.writeFileSync(target, buffer)
  const entry: SkinEntry = {
    id: skinId,
    name: (hit.name ?? '').trim() || 'Catalogue skin',
    file: target,
    model: hit.model === 'slim' ? 'slim' : 'classic',
    createdAt: Date.now(),
    sourceId: id
  }
  addSkin(entry)
  return { ...entry, dataUrl: dataUrl(target) }
}

export function getSkins(): SkinEntry[] {
  return listSkins().map((skin) => ({ ...skin, dataUrl: dataUrl(skin.file) }))
}

export function importSkinFromFile(file: string, name: string, model: 'classic' | 'slim'): SkinEntry {
  const size = pngSize(file)
  if (!size) throw new Error('That file is not a PNG image.')
  if (size.width !== 64 || (size.height !== 64 && size.height !== 32)) {
    throw new Error('Minecraft skins must be 64×64 or 64×32 pixels.')
  }
  const id = crypto.randomUUID()
  const target = path.join(dirs.skins(), `${id}.png`)
  ensureDir(dirs.skins())
  fs.copyFileSync(file, target)
  const entry: SkinEntry = {
    id,
    name: name || path.basename(file, '.png'),
    file: target,
    model,
    createdAt: Date.now()
  }
  return addSkin(entry)
}

export function importSkinFromBase64(payload: string, name: string, model: 'classic' | 'slim'): SkinEntry {
  const base64 = payload.replace(/^data:image\/png;base64,/, '')
  const id = crypto.randomUUID()
  const target = path.join(dirs.skins(), `${id}.png`)
  ensureDir(dirs.skins())
  fs.writeFileSync(target, Buffer.from(base64, 'base64'))
  const size = pngSize(target)
  if (!size || size.width !== 64 || (size.height !== 64 && size.height !== 32)) {
    fs.rmSync(target, { force: true })
    throw new Error('Minecraft skins must be 64×64 or 64×32 PNG files.')
  }
  return addSkin({ id, name: name || 'Custom skin', file: target, model, createdAt: Date.now() })
}

export function deleteSkin(id: string): void {
  const skin = listSkins().find((s) => s.id === id)
  if (skin) fs.rmSync(skin.file, { force: true })
  removeSkin(id)
}

export async function applySkinToAccount(skinId: string): Promise<void> {
  const skin = listSkins().find((s) => s.id === skinId)
  if (!skin) throw new Error('Skin not found.')
  const account = getActiveAccountRecord()
  if (!account) throw new Error('Add a Microsoft account before uploading a skin.')
  if (account.type !== 'microsoft') throw new Error('Offline accounts cannot upload skins to Mojang.')
  const secrets = accountSecrets(account.id)
  if (!secrets.accessToken) throw new Error('Your Microsoft session expired. Sign in again.')
  await uploadSkin(secrets.accessToken, skin.file, skin.model)
}

/** Writes the skin for offline instances (CustomSkinLoader layout + an optional local resource pack). */
export function applySkinLocally(instanceId: string, skinId: string, accountUuid: string): { customSkinLoader: string; resourcePack: string } {
  const instance = getInstance(instanceId)
  if (!instance) throw new Error('Instance not found.')
  const skin = listSkins().find((s) => s.id === skinId)
  if (!skin) throw new Error('Skin not found.')

  const cslDir = path.join(instance.path, 'CustomSkinLoader', 'LocalSkin', 'skins')
  ensureDir(cslDir)
  const cslFile = path.join(cslDir, `${accountUuid.replace(/-/g, '')}.png`)
  fs.copyFileSync(skin.file, cslFile)

  const packName = 'Moralta Local Skin'
  const packDir = path.join(instance.path, 'resourcepacks', packName)
  ensureDir(packDir)
  fs.writeFileSync(
    path.join(packDir, 'pack.mcmeta'),
    JSON.stringify({ pack: { pack_format: 15, description: 'Local skin applied by Moralta' } }, null, 2)
  )
  const targets = [
    'assets/minecraft/textures/entity/player/wide/steve.png',
    'assets/minecraft/textures/entity/player/wide/alex.png',
    'assets/minecraft/textures/entity/steve.png'
  ]
  for (const target of targets) {
    const full = path.join(packDir, target)
    ensureDir(path.dirname(full))
    fs.copyFileSync(skin.file, full)
  }
  const zipFile = path.join(instance.path, 'resourcepacks', `${packName}.zip`)
  const zip = new AdmZip()
  zip.addLocalFolder(packDir)
  zip.writeZip(zipFile)
  fs.rmSync(packDir, { recursive: true, force: true })

  // Enable the pack in options.txt
  const optionsFile = path.join(instance.path, 'options.txt')
  const packId = `file/${packName}.zip`
  try {
    let content = fs.existsSync(optionsFile) ? fs.readFileSync(optionsFile, 'utf8') : ''
    const line = content.split(/\r?\n/).find((l) => l.startsWith('resourcePacks:'))
    if (line) {
      const json = line.slice('resourcePacks:'.length)
      let packs: string[] = []
      try {
        packs = JSON.parse(json) as string[]
      } catch {
        packs = []
      }
      if (!packs.includes(packId)) packs.push(packId)
      content = content.replace(line, `resourcePacks:${JSON.stringify(packs)}`)
    } else {
      content += `${content.endsWith('\n') || !content ? '' : '\n'}resourcePacks:${JSON.stringify([packId])}\n`
    }
    fs.writeFileSync(optionsFile, content)
  } catch {
    /* options.txt is optional */
  }
  return { customSkinLoader: cslFile, resourcePack: zipFile }
}

export function skinPreviewData(pathOrFile: string): string {
  return dataUrl(pathOrFile)
}
