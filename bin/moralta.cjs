#!/usr/bin/env node
/*
 * CLI entry point for the published npm package.
 *
 * `npm i -g moralta-launcher` gives you a `moralta` command; this script finds
 * the Electron binary that npm installed as a dependency and starts the app
 * with its own directory as the app path, forwarding any extra arguments.
 */
const { spawn } = require('node:child_process')
const path = require('node:path')

let electronBinary
try {
  // In a plain Node process, require('electron') resolves to the binary path.
  electronBinary = require('electron')
} catch {
  console.error(
    'Moralta: the Electron runtime is missing.\n' +
      'Reinstall the package with `npm install -g moralta-launcher`, or run it from\n' +
      'a source checkout with `bun install && bun run dev`.'
  )
  process.exit(1)
}

if (typeof electronBinary !== 'string') {
  console.error('Moralta: could not locate the Electron binary. Reinstall the package.')
  process.exit(1)
}

const appDir = path.join(__dirname, '..')
const child = spawn(electronBinary, [appDir, ...process.argv.slice(2)], {
  stdio: 'inherit',
  windowsHide: false
})

child.on('error', (error) => {
  console.error(`Moralta: failed to start Electron — ${error.message}`)
  process.exit(1)
})

child.on('close', (code, signal) => {
  if (signal) process.kill(process.pid, signal)
  else process.exit(code ?? 0)
})
