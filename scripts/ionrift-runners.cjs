#!/usr/bin/env node
/**
 * Move this repo's GitHub-hosted Ubuntu Actions jobs onto IonRift runners.
 *
 * IonRift docs (https://ionrift.ai/docs) map the hosted Ubuntu labels onto its
 * 24.04 fleet, so every `runs-on:` that names a plain Ubuntu image is rewritten
 * to the IonRift label of the same size. Anything else -- macOS, Windows,
 * self-hosted jobs, matrices, array labels -- is left exactly as it is, which
 * keeps triggers, permissions, secrets and checkout refs untouched.
 *
 *   jobs:
 *     analyze:
 *   -   runs-on: ubuntu-latest
 *   +   runs-on: ionrift-2vcpu-ubuntu-2404
 *
 *   node scripts/ionrift-runners.cjs            # dry run: list what would move
 *   node scripts/ionrift-runners.cjs --write    # apply the label swap
 *
 * Optional paths (files or directories) scan a subset instead of
 * .github/workflows, which is handy for checking a workflow before it lands.
 */

const fs = require('node:fs')
const path = require('node:path')

const MAP = new Map([
  ['ubuntu-latest', 'ionrift-2vcpu-ubuntu-2404'],
  ['ubuntu-24.04', 'ionrift-2vcpu-ubuntu-2404'],
  ['ubuntu-22.04', 'ionrift-2vcpu-ubuntu-2404'],
  ['ubuntu-latest-8-cores', 'ionrift-8vcpu-ubuntu-2404']
])

// runs-on: <scalar> [ # comment ] -- the array and block forms never match.
const RUNS_ON = /^([ \t]*runs-on:[ \t]*)(['"]?)([A-Za-z0-9._-]+)\2([ \t]*(?:#.*)?)$/gm
const ANY_RUNS_ON = /^[ \t]*runs-on:[ \t]*(['"]?)([A-Za-z0-9._-]+)\1/

const args = process.argv.slice(2)
const write = args.includes('--write')
const targets = args.filter((arg) => arg !== '--write')

function workflowFiles(target) {
  if (!fs.existsSync(target)) {
    console.error(`skip ${target}: no such path`)
    return []
  }
  if (fs.statSync(target).isFile()) return [target]
  return fs
    .readdirSync(target)
    .filter((name) => /\.ya?ml$/i.test(name))
    .sort()
    .map((name) => path.join(target, name))
}

const files = (targets.length ? targets : [path.join('.github', 'workflows')]).flatMap(workflowFiles)
if (!files.length) {
  console.error('no workflow files found')
  process.exit(1)
}

let moved = 0

for (const file of files) {
  const before = fs.readFileSync(file, 'utf8')
  const pending = []

  const after = before.replace(RUNS_ON, (match, head, quote, label, tail, offset) => {
    const next = MAP.get(label)
    if (!next) return match
    moved += 1
    pending.push({ label, next, line: before.slice(0, offset).split('\n').length })
    return `${head}${quote}${next}${quote}${tail}`
  })

  if (!pending.length) continue

  for (const { label, next, line } of pending) {
    console.log(`${file}:${line}  ${label} -> ${next}`)
  }
  if (write) fs.writeFileSync(file, after)
}

// An Ubuntu job the table does not cover needs a human to pick a size, so say so.
for (const file of files) {
  fs.readFileSync(file, 'utf8')
    .split(/\r?\n/)
    .forEach((text, index) => {
      const match = ANY_RUNS_ON.exec(text)
      if (!match) return
      const label = match[2]
      if (!label.startsWith('ubuntu-') || MAP.has(label)) return
      console.log(`${file}:${index + 1}  left alone: no IonRift size chosen for ${label}`)
    })
}

console.log(
  moved
    ? `${write ? 'moved' : 'would move'} ${moved} label(s)${write ? '' : ' - rerun with --write to apply'}`
    : 'nothing to move: every hosted Ubuntu job already runs on IonRift'
)