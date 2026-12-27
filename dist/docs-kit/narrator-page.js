/**
 * narrator-page.js — switch Narrator on for one built page.
 *
 * The contract between a page, bd-narrate and the player, in one place, so
 * every site's generator keeps it the same way: the docs-kit generator calls
 * it for a page with `narrator: true` in its front matter, and a site with its
 * own generator requires it from the package (dist/docs-kit/narrator-page.js).
 *
 *   narratePage, from this module's exports:
 *   const result = narratePage(bodyHtml, { slug, recordsDir, recordsUrl });
 *   // result.html: the body with its spoken blocks marked, and the player
 *   //   before it when the record matches. Put result.articleAttr on the
 *   //   element that holds the body and nothing else (or pass wrap: true for
//   a wrapper).
 *   // result.status: 'narrated' | 'no-record' | 'out-of-date'
 *   // result.message: why there is no player, naming the page, or ''
 *
 * Spoken: paragraphs, headings, list items and quotes in the body. Never
 * code, figures, captions, tables, embeds, demos, or anything marked
 * data-narrator-skip. The fingerprint is the walker's (narrator-text.js), the
 * one bd-narrate writes into the record, so the build and the record agree.
 * The player is added only when <records>/<slug>.json matches; otherwise the
 * page is still marked, so `npx bd-narrate` can read the built page.
 *
 * Needs jsdom (an optional peer, as bd-narrate does): loaded only when a page
 * asks for narration.
 */

'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// Candidate spoken blocks, and what is never spoken.
const BLOCKS = 'p, h1, h2, h3, h4, h5, h6, li, blockquote';
// The engine's own media components (gallery, bd-video) are silent too; a
// site adds its own with `silent`.
// Inline code is spoken (a sentence keeps its words); a code block is not. A
// callout is an aside with real content, so only other asides are silent.
const SILENT = 'pre, figure, figcaption, table, iframe, video, audio, object, embed, svg, nav, aside:not(.callout), details, form, .demo-preview, .gallery, .bd-video, [data-narrator-skip], [hidden], [aria-hidden="true"]';
// A list item or quote holding its own blocks is not one block: its
// paragraphs (or nested items) are.
const HOLDS_BLOCKS = 'p, ul, ol, blockquote, h1, h2, h3, h4, h5, h6';
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

// The walker beside this file: the player's and bd-narrate's own.
function loadWalker() {
  return require('./narrator-text.js');
}

function loadJsdom() {
  try {
    return require('jsdom').JSDOM;
  } catch (err) {
    throw new Error('narrator-page: a page has `narrator: true`, which needs jsdom. Install it: npm install -D jsdom');
  }
}

// narrator.config.json at the site root: `records` (where bd-narrate writes
// records, relative to the root) and optional `recordsUrl` (where the site
// serves them; defaults to /<records>).
function readConfig(root) {
  const file = path.join(root, 'narrator.config.json');
  if (!fs.existsSync(file)) {
    throw new Error('narrator-page: a page has `narrator: true` but there is no narrator.config.json at ' + root);
  }
  const config = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!config.records) throw new Error('narrator-page: narrator.config.json needs "records"');
  return config;
}

// A records folder outside the site root has no URL of its own to guess.
function recordsUrlOf(config) {
  const records = String(config.records).replace(/^\.?\/+/, '');
  if (!config.recordsUrl && (records.split('/').includes('..') || path.isAbsolute(String(config.records)))) {
    throw new Error('narrator-page: "records" in narrator.config.json is outside the site, so it needs "recordsUrl" too');
  }
  return (config.recordsUrl || '/' + records).replace(/\/+$/, '');
}

// Text a list item or quote holds outside its nested blocks: "Parent item"
// in <li>Parent item<ul>…</ul></li>.
function hasOwnText(el) {
  return Array.prototype.some.call(el.childNodes, function own(child) {
    if (child.nodeType === 3) return child.textContent.trim().length > 0;
    return child.nodeType === 1 && !child.matches(HOLDS_BLOCKS) && child.textContent.trim().length > 0;
  });
}

function isSpoken(el, silent) {
  if (el.closest(silent)) return false;
  // With text of its own it is one block, nested items read inline.
  if ((el.tagName === 'LI' || el.tagName === 'BLOCKQUOTE') && el.querySelector(HOLDS_BLOCKS) && !hasOwnText(el)) return false;
  // Inside an already spoken block (a heading in a quote): the outer one reads it.
  const outer = el.parentElement && el.parentElement.closest('[data-narrator-block]');
  if (outer) return false;
  return el.textContent.trim().length > 0;
}

function escapeAttr(value) {
  return String(value).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}

// options: slug (required); where records are: config + root (the site's
// narrator.config.json), or recordsDir + recordsUrl directly; wrap (true:
// return the body inside a .narrator-article wrapper carrying the article
// attribute; false, the default: the caller puts `articleAttr` on its own
// container); silent (extra selectors never spoken); source (names the page
// in messages); silentDefaults (replaces the built-in silent list).
function narratePage(bodyHtml, options) {
  const opts = options || {};
  const slug = opts.slug;
  const source = opts.source || slug;
  if (!SLUG.test(slug || '')) {
    throw new Error('narrator-page: "' + slug + '" (' + source + ') is not a usable slug: lowercase letters, digits and hyphens only');
  }
  const root = opts.root || process.cwd();
  let recordsDir = opts.recordsDir;
  let recordsUrl = opts.recordsUrl;
  if (recordsDir && !recordsUrl) {
    throw new Error('narrator-page: recordsDir needs recordsUrl, the address the site serves the records from');
  }
  if (!recordsDir) {
    const config = opts.config || readConfig(root);
    recordsDir = path.join(root, config.records);
    recordsUrl = recordsUrl || recordsUrlOf(config);
  }
  recordsUrl = String(recordsUrl || '').replace(/\/+$/, '');
  // silent adds to the defaults; silentDefaults replaces them.
  const base = opts.silentDefaults || SILENT;
  const silent = opts.silent ? base + ', ' + opts.silent : base;
  const JSDOM = loadJsdom();
  const walker = loadWalker();

  // Parsed as a document body, not inside a wrapper, so a stray closing tag
  // in the body cannot end the wrapper early and lose content.
  const doc = new JSDOM('<!doctype html><body>' + bodyHtml + '</body>').window.document;
  const body = doc.body;
  Array.prototype.forEach.call(body.querySelectorAll(BLOCKS), function mark(el) {
    if (!isSpoken(el, silent)) return;
    el.setAttribute('data-narrator-block', '');
    // Media inside a spoken block (an embed in a paragraph) stays silent.
    Array.prototype.forEach.call(el.querySelectorAll(silent), function quiet(inner) {
      inner.setAttribute('data-narrator-skip', '');
    });
  });

  const script = walker.script(body);
  const fingerprint = crypto.createHash('sha256').update(script.text, 'utf8').digest('hex');
  const recordFile = path.join(recordsDir, slug + '.json');
  let status = 'no-record';
  let message = source + ': no narration yet. Run npx bd-narrate, then build again.';
  let version = null;
  if (fs.existsSync(recordFile)) {
    let record;
    try {
      record = JSON.parse(fs.readFileSync(recordFile, 'utf8'));
    } catch (err) {
      throw new Error('narrator-page: ' + path.relative(root, recordFile) + ' is not valid JSON (' + err.message + '). Fix or delete it, then run npx bd-narrate.');
    }
    if (record.fingerprint === fingerprint) {
      status = 'narrated';
      message = '';
      version = Number.isInteger(record.version) ? record.version : null;
    } else {
      status = 'out-of-date';
      message = source + ': the narration is out of date, the text changed since it was recorded. Run npx bd-narrate, then build again.';
    }
  }

  // ?v= so a new narration is never served from a cached record.
  const src = recordsUrl + '/' + slug + '.json' + (version ? '?v=' + version : '');
  const player = status === 'narrated'
    ? '<div class="narrator" data-narrator data-narrator-src="' + escapeAttr(src) + '"></div>\n'
    : '';
  const articleAttr = ' data-narrator-article="' + slug + '"';
  const html = opts.wrap
    ? player + '<div class="narrator-article"' + articleAttr + '>' + body.innerHTML + '</div>'
    : player + body.innerHTML;
  return { html: html, articleAttr: articleAttr, status: status, message: message, warning: message, fingerprint: fingerprint, blocks: script.blocks.length };
}

module.exports = { narratePage, readConfig, recordsUrlOf, loadJsdom, BLOCKS, SILENT, SLUG };
