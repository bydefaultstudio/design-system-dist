#!/usr/bin/env node
/**
 * migrate-type.js - `npx bd-migrate-type [dir] [--dry-run] [--force]`
 *
 * Renames the 8.x type names to their 9.0.0 roles in a project: tokens
 * (--headline-size to --display-xl-size and so on) and classes
 * (.text-size-xl to .body-2xl). Run it in the same change that upgrades to
 * 9.0.0, before anything else: --label-* meant the eyebrow until 9.0.0 and
 * means the field label from it, so a theme's --label-size has to become
 * --eyebrow-size or it starts styling form labels.
 *
 * Whole names only: a name with a word character or a hyphen on either side
 * is left alone, so --page-header-title-size and --app-nav-label-size are
 * untouched. Text between `type-names:start` and `type-names:end` is skipped
 * (the engine keeps its deprecated block there). Prints every change with its
 * file and line; --dry-run prints them and writes nothing.
 *
 * Run it once. A second run would read the new --label-* (the field label)
 * as the old eyebrow, so it refuses when the project already uses a 9.0.0
 * type name, unless --force says the --label-* names are still the old ones.
 * The engine's own files (the package stamp anywhere in them, or the same
 * bytes as a file in the installed package), symlinks and files that are not
 * UTF-8 are left alone.
 */
'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const TOKENS = {
  '--headline-size': '--display-xl-size',
  '--headline-weight': '--display-xl-weight',
  '--headline-leading': '--display-xl-leading',
  '--headline-tracking': '--display-xl-tracking',
  '--headline-width': '--display-xl-width',
  '--title-size': '--display-m-size',
  '--title-weight': '--display-m-weight',
  '--title-leading': '--display-m-leading',
  '--title-tracking': '--display-m-tracking',
  '--title-family': '--heading-family',
  '--subline-size': '--body-xl-size',
  '--subline-weight': '--body-xl-weight',
  '--label-size': '--eyebrow-size',
  '--label-weight': '--eyebrow-weight',
  '--label-leading': '--eyebrow-leading',
  '--label-tracking': '--eyebrow-tracking',
  '--body-size': '--body-m-size',
  '--body-weight': '--body-m-weight',
  '--body-leading': '--body-m-leading',
  '--body-tracking': '--body-m-tracking',
  '--text-size-xl': '--body-2xl-size',
  '--text-size-l': '--body-l-size',
  '--text-size-m': '--body-m-size',
  '--text-size-s': '--body-s-size',
  '--text-size-xs': '--body-s-size',
};

// Each class keeps its value: .text-size-xl is 28px, which is .body-2xl, and
// never .body-xl (24px). xs and s were both 14px.
const CLASSES = {
  'text-size-xlarge': 'body-2xl',
  'text-size-xl': 'body-2xl',
  'text-size-large': 'body-l',
  'text-size-l': 'body-l',
  'text-size-medium': 'body-m',
  'text-size-m': 'body-m',
  'text-size-xsmall': 'body-s',
  'text-size-xs': 'body-s',
  'text-size-small': 'body-s',
  'text-size-s': 'body-s',
};

const EXTENSIONS = new Set(['.css', '.scss', '.sass', '.less', '.pcss', '.html', '.htm', '.md', '.js', '.mjs', '.cjs', '.ts', '.tsx', '.jsx', '.vue', '.svelte', '.astro', '.json', '.njk', '.liquid']);
const SKIP_DIRS = new Set(['node_modules', '.git', '.claude', 'dist', '_site', '.wrangler', '.next', 'build']);
const SKIP_FILES = new Set(['CHANGELOG.md', 'package-lock.json']);
// Files the package stamps carry this line, near the top or (DESIGN.md) far
// down. They are the engine's own, already 9.0.0 or about to be replaced, so
// they are neither rewritten nor read as a sign the project is migrated.
const ENGINE_STAMP = '@bydefaultstudio/design-system v';
// A project that sets or reads any of these tokens has been migrated (or was
// written for 9.0.0), so its --label-* already means the field label. Tokens
// only: generated pages carry 9.0 classes (.body-s) whether or not anyone
// migrated anything.
const MIGRATED_RE = /(?<![\w$@-])(--eyebrow-(size|weight|leading|tracking)|--display-(xl|l|m)-[a-z]+|--heading-(family|h[1-6]-[a-z]+)|--body-(2xl|xl|l|m|s|2xs)-[a-z]+)(?![\w-])/;
const PACKAGE_DIR = path.join('node_modules', '@bydefaultstudio', 'design-system');

// Hashes of every file the installed package holds. bd-sync and the docs kit
// copy engine files into a project byte for byte, and not all of them carry
// the stamp (DESIGN.md has it far down, an app's CSS has none), so a file
// whose bytes match one in the package is the engine's, wherever it sits.
function packageHashes(root) {
  const hashes = new Set();
  const dir = path.join(root, PACKAGE_DIR);
  if (!fs.existsSync(dir)) return hashes;
  (function add(d) {
    for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
      if (entry.isSymbolicLink()) continue;
      const full = path.join(d, entry.name);
      if (entry.isDirectory()) {
        if (entry.name !== 'node_modules') add(full);
      } else {
        hashes.add(crypto.createHash('sha1').update(fs.readFileSync(full)).digest('hex'));
      }
    }
  })(dir);
  return hashes;
}

function escape(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Longest names first, so --text-size-xl never matches as --text-size-x + l.
// A $ or @ before a name makes it a Sass or Less variable, left alone.
function wholeNames(map) {
  const names = Object.keys(map).sort((a, b) => b.length - a.length).map(escape);
  return new RegExp(`(?<![\\w$@-])(${names.join('|')})(?![\\w-])`, 'g');
}
const TOKEN_RE = wholeNames(TOKENS);
const CLASS_RE = wholeNames(CLASSES);

// Rewrites one file's text. Returns the new text, a change per line, the
// text outside the marked regions, and whether a region was left open.
function migrateText(text) {
  const changes = [];
  const outside = [];
  let skipping = false;
  const lines = text.split('\n').map((line, i) => {
    // A marker line itself may hold names (`/* type-names:end */ --x`), so
    // the line that opens a region is skipped whole, as is the line closing it.
    if (line.includes('type-names:start')) skipping = true;
    if (skipping) {
      if (line.includes('type-names:end')) skipping = false;
      return line;
    }
    outside.push(line);
    const next = line
      .replace(TOKEN_RE, (m) => TOKENS[m])
      .replace(CLASS_RE, (m) => CLASSES[m]);
    if (next !== line) changes.push({ line: i + 1, before: line.trim(), after: next.trim() });
    return next;
  });
  return { text: lines.join('\n'), changes, outside: outside.join('\n'), unclosed: skipping };
}

// Symlinks are skipped, file or folder: following one could rewrite a file
// outside the project.
function walk(dir, out) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isSymbolicLink()) continue;
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) walk(path.join(dir, entry.name), out);
    } else if (EXTENSIONS.has(path.extname(entry.name)) && !SKIP_FILES.has(entry.name)) {
      out.push(path.join(dir, entry.name));
    }
  }
  return out;
}

const USAGE = 'Usage: npx bd-migrate-type [folder] [--dry-run] [--force]';

function main(argv) {
  const unknown = argv.filter((a) => a.startsWith('-') && a !== '--dry-run' && a !== '--force');
  if (unknown.length) {
    console.error(`bd-migrate-type: unknown option ${unknown.join(', ')}. Nothing was changed.\n${USAGE}`);
    return 1;
  }
  const args = argv.filter((a) => !a.startsWith('-'));
  const dryRun = argv.includes('--dry-run');
  const force = argv.includes('--force');
  const root = path.resolve(args[0] || '.');
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) {
    console.error(`bd-migrate-type: ${root} is not a folder\n${USAGE}`);
    return 1;
  }
  const self = path.resolve(__filename);
  const rel = (f) => path.relative(root, f);

  // Read and migrate everything before writing anything, so an unreadable
  // file stops the run with the project untouched.
  const plan = [];
  const skipped = [];
  try {
    const engine = packageHashes(root);
    for (const file of walk(root, [])) {
      if (path.resolve(file) === self) continue;
      const bytes = fs.readFileSync(file);
      const before = bytes.toString('utf8');
      if (!Buffer.from(before, 'utf8').equals(bytes)) {
        skipped.push(`${rel(file)} (not UTF-8)`);
        continue;
      }
      if (before.includes(ENGINE_STAMP) || engine.has(crypto.createHash('sha1').update(bytes).digest('hex'))) continue;
      const result = migrateText(before);
      if (result.unclosed) console.warn(`bd-migrate-type: ${rel(file)} opens a type-names region it never closes; everything after it was left alone.`);
      plan.push({ file, before, ...result });
    }
  } catch (err) {
    console.error(`bd-migrate-type: could not read ${err.path ? rel(err.path) : 'a file'} (${err.code || err.message}). Nothing was changed.`);
    return 1;
  }

  if (!force) {
    const already = plan.find((p) => MIGRATED_RE.test(p.outside));
    if (already) {
      console.error(`bd-migrate-type: ${rel(already.file)} already uses a 9.0.0 type name, so this project looks migrated. A second run would turn the field label's --label-* into --eyebrow-*. Nothing was changed. Add --force only if every --label-* here still means the eyebrow.`);
      return 1;
    }
  }

  let total = 0;
  const written = [];
  for (const p of plan) {
    if (!p.changes.length) continue;
    total += p.changes.length;
    for (const c of p.changes) console.log(`${rel(p.file)}:${c.line}\n  - ${c.before}\n  + ${c.after}`);
    if (dryRun) continue;
    // Write beside the file, then rename over it, so a failed write never
    // leaves a file empty.
    const tmp = `${p.file}.bd-migrate-type.tmp`;
    try {
      fs.writeFileSync(tmp, p.text);
      fs.renameSync(tmp, p.file);
      written.push(rel(p.file));
    } catch (err) {
      fs.rmSync(tmp, { force: true });
      console.error(`bd-migrate-type: could not write ${rel(p.file)} (${err.code || err.message}). Already written: ${written.length ? written.join(', ') : 'none'}.`);
      return 1;
    }
  }
  for (const s of skipped) console.warn(`bd-migrate-type: skipped ${s}; rename its type names by hand.`);
  const verb = dryRun ? 'would change' : 'changed';
  console.log(`bd-migrate-type: ${verb} ${total} line(s) in ${root}${dryRun ? ' (dry run, nothing written)' : ''}`);
  return 0;
}

// Old names left in a text outside the marked regions, for the engine's own
// check (scripts/verify-type-names.js). --label-* is a live name since 9.0.0,
// so it is not counted.
function oldNamesIn(text) {
  return migrateText(text).changes
    .map((c) => ({ line: c.line, names: (c.before.match(TOKEN_RE) || []).concat(c.before.match(CLASS_RE) || []).filter((n) => !n.startsWith('--label-')) }))
    .filter((c) => c.names.length);
}

module.exports = { TOKENS, CLASSES, migrateText, oldNamesIn, main };

if (require.main === module) process.exit(main(process.argv.slice(2)));
