/* Extracts the cached Electron archive into node_modules/electron/dist. */
const AdmZip = require('adm-zip')
const fs = require('node:fs')
const path = require('node:path')

const cacheRoot = path.join(process.env.LOCALAPPDATA || '', 'electron', 'Cache')
const target = path.join('node_modules', 'electron', 'dist')
const wanted = require('../node_modules/electron/package.json').version

function findZip() {
  if (!fs.existsSync(cacheRoot)) return null
  const matches = []
  for (const dir of fs.readdirSync(cacheRoot)) {
    const full = path.join(cacheRoot, dir)
    if (!fs.statSync(full).isDirectory()) continue
    for (const file of fs.readdirSync(full)) {
      if (file.endsWith('.zip')) matches.push(path.join(full, file))
    }
  }
  return matches.find((file) => file.includes(`v${wanted}-`)) ?? matches[0] ?? null
}

const zipPath = findZip()
if (!zipPath) {
  console.error('No Electron archive found in the cache.')
  process.exit(1)
}

console.log('Extracting', zipPath)
const zip = new AdmZip(zipPath)
const entries = zip.getEntries()
console.log('Entries:', entries.length)
fs.rmSync(target, { recursive: true, force: true })
fs.mkdirSync(target, { recursive: true })
zip.extractAllTo(target, true)
fs.writeFileSync(path.join('node_modules', 'electron', 'path.txt'), 'electron.exe')
const binary = path.join(target, 'electron.exe')
console.log('electron.exe present:', fs.existsSync(binary), fs.existsSync(binary) ? fs.statSync(binary).size : 0)
