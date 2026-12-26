#!/usr/bin/env node
// Lists CSS selectors that are declared more than once in a stylesheet.
// global.css grew into two generations of rules because nothing checked this.
//
//   node scripts/css-dupes.mjs                      # report every stylesheet
//   node scripts/css-dupes.mjs src/renderer/styles/global.css
//   node scripts/css-dupes.mjs --max 0              # exit 1 if any selector string repeats
//   node scripts/css-dupes.mjs --blocks 0           # exit 1 if any rule repeats an earlier one
//
// Two counts, and they are not the same thing:
//   selectors  one entry per rule, so ".a, .b { }" counts once, exactly as written
//   extra blocks  the number of rule blocks that repeat an earlier selector string.
//              this is the real size of the work: each one is a block that only
//              exists to override the block above it.
//
// No dependencies. Reads the files as text and walks the braces, so it works
// with any formatting.

import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
const flag = (name) => {
  const at = args.indexOf(name);
  return at === -1 ? null : Number(args[at + 1]);
};
const max = flag('--max');
const maxBlocks = flag('--blocks');
const used = new Set();
for (const name of ['--max', '--blocks']) {
  const at = args.indexOf(name);
  if (at !== -1) { used.add(at); used.add(at + 1); }
}
const paths = args.filter((a, i) => !used.has(i));

function files() {
  if (paths.length) return paths;
  const dir = 'src/renderer/styles';
  return readdirSync(dir).filter((f) => f.endsWith('.css')).map((f) => join(dir, f));
}

// split a stylesheet into { selector, media } entries, ignoring comments.
// Frames inside @keyframes and blocks inside @font-face are not selectors.
function entries(css) {
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = [];
  const stack = []; // open blocks: { isAtRule, prelude, hadDecls }
  let buf = '';
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (ch === '{') {
      const sel = buf.trim().replace(/\s+/g, ' ');
      buf = '';
      const isAtRule = sel.startsWith('@');
      stack.push({ isAtRule, prelude: sel, hadDecls: false });
      const inKeyframes = stack.some((b) => b.isAtRule && /@(-[a-z]+-)?keyframes/.test(b.prelude));
      const inFont = stack.some((b) => b.isAtRule && /@font-face|@property|@counter-style/.test(b.prelude));
      if (!isAtRule && sel && !inKeyframes && !inFont) {
        const media = [...stack].reverse().find((b) => b.isAtRule && b.prelude.startsWith('@media'));
        out.push({ selector: sel, media: media ? media.prelude : null });
      }
      continue;
    }
    if (ch === '}') {
      buf = '';
      stack.pop();
      continue;
    }
    if (stack.length && !stack[stack.length - 1].isAtRule) {
      // inside a declaration block
      continue;
    }
    buf += ch;
  }
  return out;
}

let bad = 0;
for (const file of files()) {
  const list = entries(readFileSync(file, 'utf8'));
  const counts = new Map();
  for (const e of list) {
    const key = e.selector;
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  const dupes = [...counts].filter(([, n]) => n > 1).sort((a, b) => b[1] - a[1]);
  const extra = dupes.reduce((s, [, n]) => s + n - 1, 0);
  console.log(`${file}: ${list.length} rules, ${dupes.length} selectors declared more than once, ${extra} extra rule blocks`);
  for (const [sel, n] of dupes.slice(0, 20)) console.log(`  ${n}x  ${sel}`);
  if (dupes.length > 20) console.log(`  ... and ${dupes.length - 20} more`);
  if (max !== null && dupes.length > max) bad = 1;
  if (maxBlocks !== null && extra > maxBlocks) bad = 1;
}

if (bad) {
  const limit = max !== null ? `--max ${max}` : `--blocks ${maxBlocks}`;
  console.log(`\nfail: over ${limit}`);
}
process.exit(bad);
