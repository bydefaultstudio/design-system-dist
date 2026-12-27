#!/usr/bin/env node
/**
 * bd-narrate: narrate the articles whose spoken text changed.
 *
 *   npx bd-narrate [--only <slug>] [--dry-run]
 *
 * Reads narrator.config.json in the directory it runs in, finds every
 * generated page holding [data-narrator-article], and builds its script with
 * narrator-text.js, the walker the player uses, so the words sent to the
 * voice and the words the page highlights are the same. Same fingerprint as
 * the page's record: skipped, nothing spent. Otherwise the provider makes
 * the audio and timings, the audio is uploaded as narration/<slug>/v<N>.mp3,
 * and the record is written with version N (spec/narrator.md).
 *
 * The slug is the article's data-narrator-article value when it has one,
 * else the page path relative to `pages`, without .html, slashes to "-".
 *
 * --dry-run lists what would be narrated, its characters and the most it
 * can cost (one credit per character at most), and spends nothing.
 *
 * Slugs are lowercase letters, digits and hyphens, and unique across the
 * pages; a bad or repeated one fails the run before anything is spent.
 *
 * Needs jsdom, an optional peer: npm install -D jsdom
 */

'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const CWD = process.cwd();
const CONFIG_FILE = 'narrator.config.json';
const UPLOAD_TYPES = ['folder', 'r2'];
const SLUG = /^[a-z0-9][a-z0-9-]*$/;

// The walker sits in dist/js beside dist/tools in the package, and in
// assets/js in this repo.
function requireWalker() {
  const candidates = [
    path.join(__dirname, '..', 'js', 'narrator-text.js'),
    path.join(__dirname, '..', 'assets', 'js', 'narrator-text.js'),
  ];
  const found = candidates.find((file) => fs.existsSync(file));
  if (!found) fail('cannot find narrator-text.js beside this command');
  return require(found);
}

function fail(message) {
  console.error(`bd-narrate: ${message}`);
  process.exit(1);
}

function parseArgs(argv) {
  const args = { only: null, dryRun: false };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--dry-run') args.dryRun = true;
    else if (argv[i] === '--only') args.only = argv[++i] || fail('--only needs a slug');
    else if (argv[i] === '--help' || argv[i] === '-h') {
      console.log('Usage: npx bd-narrate [--only <slug>] [--dry-run]\nReads narrator.config.json in this directory.');
      process.exit(0);
    } else fail(`unknown option ${argv[i]}`);
  }
  return args;
}

function loadConfig() {
  const file = path.join(CWD, CONFIG_FILE);
  if (!fs.existsSync(file)) fail(`no ${CONFIG_FILE} in ${CWD}`);
  let config;
  try {
    config = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    fail(`${CONFIG_FILE} is not valid JSON: ${err.message}`);
  }
  const problems = [];
  for (const key of ['pages', 'records', 'provider', 'model', 'voice']) {
    if (typeof config[key] !== 'string' || !config[key].trim()) problems.push(`"${key}" must be a non-empty string`);
  }
  if (config.provider && !/^[a-z0-9-]+$/.test(config.provider)) problems.push('"provider" must be a provider name, like "elevenlabs"');
  const upload = config.upload;
  if (!upload || !UPLOAD_TYPES.includes(upload.type)) {
    problems.push(`"upload.type" must be one of ${UPLOAD_TYPES.join(', ')}`);
  } else {
    if (typeof upload.publicBase !== 'string' || !upload.publicBase) problems.push('"upload.publicBase" must be the public URL prefix of the audio');
    if (upload.type === 'folder' && (typeof upload.dir !== 'string' || !upload.dir)) problems.push('"upload.dir" must name the folder the mp3s go in');
    if (upload.type === 'r2' && (typeof upload.bucket !== 'string' || !upload.bucket)) problems.push('"upload.bucket" must name the R2 bucket');
  }
  if (problems.length) fail(`${CONFIG_FILE} is not usable:\n  - ${problems.join('\n  - ')}`);
  return config;
}

//
//------- Finding pages -------//
//

function walkHtml(dir, out) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkHtml(full, out);
    else if (entry.name.endsWith('.html')) out.push(full);
  }
  return out;
}

function globToRegExp(pattern) {
  const source = pattern
    .split('**/').map((part) => part
      .split('**').map((piece) => piece
        .replace(/[.+^${}()|[\]\\]/g, '\\$&')
        .replace(/\*/g, '[^/]*')
        .replace(/\?/g, '[^/]'))
      .join('.*'))
    .join('(?:.*/)?');
  return new RegExp(`^${source}$`);
}

// `pages` is a folder, one file, or a glob. Returns the files and the folder
// slugs are taken relative to.
function findPages(pages) {
  const absolute = path.resolve(CWD, pages);
  if (!/[*?]/.test(pages)) {
    if (!fs.existsSync(absolute)) fail(`"pages" (${pages}) does not exist; generate the site first`);
    if (fs.statSync(absolute).isDirectory()) return { base: absolute, files: walkHtml(absolute, []) };
    return { base: path.dirname(absolute), files: [absolute] };
  }
  const parts = pages.split('/');
  const staticParts = [];
  while (parts.length && !/[*?]/.test(parts[0])) staticParts.push(parts.shift());
  const base = path.resolve(CWD, staticParts.join('/') || '.');
  if (!fs.existsSync(base)) fail(`"pages" (${pages}) matches nothing: ${base} does not exist`);
  const match = globToRegExp(parts.join('/'));
  const files = walkHtml(base, []).filter((file) => match.test(path.relative(base, file).split(path.sep).join('/')));
  return { base, files };
}

function slugFor(base, file, article) {
  const named = (article.getAttribute('data-narrator-article') || '').trim();
  if (named) return named;
  return path.relative(base, file).split(path.sep).join('/').replace(/\.html$/, '').replace(/\//g, '-');
}

// The slug names a record file and an upload key, so it must be safe in both
// and name one article only. Returns every problem, for one failure message.
function slugProblems(pages) {
  const problems = [];
  const seen = new Map();
  for (const { slug, file } of pages) {
    if (!SLUG.test(slug)) {
      problems.push(`"${slug}" (${file}) is not a usable slug: lowercase letters, digits and hyphens only. Set data-narrator-article="<slug>" on the article`);
    } else if (seen.has(slug)) {
      problems.push(`"${slug}" names two articles: ${seen.get(slug)} and ${file}. Give one a data-narrator-article="<slug>"`);
    } else {
      seen.set(slug, file);
    }
  }
  return problems;
}

//
//------- Upload -------//
//

function upload(config, key, audio) {
  const target = config.upload;
  const url = `${target.publicBase.replace(/\/$/, '')}/${key}`;
  if (target.type === 'folder') {
    const file = path.join(CWD, target.dir, key);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, audio);
    return url;
  }
  const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'bd-narrate-')), 'audio.mp3');
  fs.writeFileSync(tmp, audio);
  try {
    runWrangler(['r2', 'object', 'put', `${target.bucket}/${key}`, '--file', tmp,
      '--content-type', 'audio/mpeg', '--cache-control', 'public, max-age=31536000, immutable', '--remote']);
  } catch (err) {
    // The audio is paid for: keep it, so a retry can upload it by hand.
    throw new Error(`the upload of ${key} failed (${err.message}). The audio is kept at ${tmp}`);
  }
  fs.rmSync(path.dirname(tmp), { recursive: true, force: true });
  return url;
}

// The project's own wrangler, run by this Node: no npx, so no shell, which
// Windows needs for npx.cmd. npx is the fallback when it is not installed.
function runWrangler(args) {
  let bin = null;
  try {
    bin = path.join(path.dirname(require.resolve('wrangler/package.json', { paths: [CWD] })), 'bin', 'wrangler.js');
  } catch { /* not installed here */ }
  if (bin && fs.existsSync(bin)) execFileSync(process.execPath, [bin, ...args], { stdio: 'inherit' });
  else execFileSync('npx', ['wrangler', ...args], { stdio: 'inherit', shell: process.platform === 'win32' });
}

//
//------- Main -------//
//

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const config = loadConfig();
  const text = requireWalker();
  let JSDOM;
  try {
    ({ JSDOM } = require('jsdom'));
  } catch (err) {
    if (err && err.code === 'MODULE_NOT_FOUND') fail('bd-narrate needs jsdom: npm install -D jsdom');
    throw err;
  }
  const providerFile = path.join(__dirname, `narrate-${config.provider}.js`);
  if (!fs.existsSync(providerFile)) fail(`no provider "${config.provider}" (looked for ${path.basename(providerFile)})`);
  const provider = require(providerFile);

  const { base, files } = findPages(config.pages);
  if (!files.length) fail(`no .html pages under "${config.pages}"; generate the site first`);
  const recordsDir = path.resolve(CWD, config.records);
  const pages = [];
  for (const file of files) {
    const html = fs.readFileSync(file, 'utf8');
    if (!html.includes('data-narrator-article')) continue;
    const doc = new JSDOM(html).window.document;
    const article = doc.querySelector('[data-narrator-article]');
    if (!article) continue;
    pages.push({ slug: slugFor(base, file, article), file: path.relative(CWD, file), article });
  }
  // Every page, not only --only's: two articles sharing a slug share a record.
  const problems = slugProblems(pages);
  if (problems.length) fail(`nothing was narrated:\n  - ${problems.join('\n  - ')}`);

  const work = [];
  for (const { slug, article } of pages) {
    if (args.only && slug !== args.only) continue;
    const script = text.script(article);
    const fingerprint = text.fingerprint(script.text);
    const recordFile = path.join(recordsDir, `${slug}.json`);
    let previous = null;
    if (fs.existsSync(recordFile)) {
      try {
        previous = JSON.parse(fs.readFileSync(recordFile, 'utf8'));
      } catch (err) {
        fail(`${path.relative(CWD, recordFile)} is not valid JSON (${err.message}); fix or delete it, then run again`);
      }
    }
    if (previous && previous.fingerprint === fingerprint) {
      console.log(`  ✓ ${slug}: up to date (v${previous.version})`);
      continue;
    }
    if (!script.text.trim()) {
      console.warn(`  ! ${slug}: no spoken text in [data-narrator-block], skipped`);
      continue;
    }
    work.push({ slug, script, fingerprint, recordFile, version: ((previous && previous.version) || 0) + 1 });
  }

  const chars = work.reduce((sum, item) => sum + item.script.text.length, 0);
  if (args.dryRun) {
    for (const item of work) console.log(`  → ${item.slug}: v${item.version}, ${item.script.text.length} characters`);
    console.log(`bd-narrate --dry-run: ${work.length} to narrate, ${chars} characters, at most ${chars} credits. Nothing spent.`);
    return;
  }
  if (!work.length) {
    console.log(args.only ? `bd-narrate: nothing to narrate for ${args.only}` : 'bd-narrate: every narration is up to date');
    return;
  }

  for (const item of work) {
    console.log(`  … ${item.slug}: narrating ${item.script.text.length} characters`);
    const result = await provider.narrate({ blocks: item.script.blocks, model: config.model, voice: config.voice });
    const key = `narration/${item.slug}/v${item.version}.mp3`;
    const audio = upload(config, key, result.audio);
    const record = {
      version: item.version,
      fingerprint: item.fingerprint,
      provider: config.provider,
      model: config.model,
      voice: config.voice,
      created: new Date().toISOString().slice(0, 10),
      audio,
      duration: result.duration,
      blocks: result.blocks,
    };
    fs.mkdirSync(path.dirname(item.recordFile), { recursive: true });
    fs.writeFileSync(item.recordFile, JSON.stringify(record) + '\n');
    console.log(`  ✓ ${item.slug}: v${item.version}, ${result.duration}s → ${path.relative(CWD, item.recordFile)}`);
  }
}

if (require.main === module) {
  main().catch((err) => fail(err.message));
}

module.exports = { globToRegExp, slugFor, slugProblems };
