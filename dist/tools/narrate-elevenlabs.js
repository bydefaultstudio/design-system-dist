#!/usr/bin/env node
/**
 * narrate-elevenlabs.js: the ElevenLabs provider for bd-narrate.
 *
 * One provider, one file: bd-narrate loads `narrate-<provider>.js` beside
 * itself, and every provider exports narrate({ blocks, model, voice }) →
 * { audio: Buffer, blocks: [[{ w, s, e, o }]], duration }. Only voices that
 * return timings qualify, so the words come from the voice itself and need
 * no alignment step.
 *
 * Calls POST /v1/text-to-speech/{voice}/with-timestamps, which returns the
 * audio and a per-character alignment in one response. Ported from the
 * Narrator app's worker/convert.js: blocks are never split across requests,
 * the neighbouring chunks go along as previous_text / next_text (free, and
 * it keeps the prosody across a seam), and words are derived by walking the
 * character alignment once.
 *
 * The key is read from ELEVENLABS_API_KEY and sent as xi-api-key; it is
 * never written anywhere. Not a command of its own: run bd-narrate.
 */

'use strict';

const ENDPOINT = 'https://api.elevenlabs.io/v1/text-to-speech/';

// A request's text limit, by model. Blocks are packed up to it, never split.
const CHUNK_LIMITS = {
  eleven_flash_v2_5: 40000,
  eleven_turbo_v2_5: 40000,
  eleven_multilingual_v2: 10000,
};
const DEFAULT_CHUNK_LIMIT = 5000;

// The format every request asks for: constant 128 kbps, which makes a
// chunk's duration its byte length / 16,000 (128,000 bits / 8).
const OUTPUT_FORMAT = 'mp3_44100_128';
const MP3_BYTES_PER_SECOND = 128000 / 8;

// Context sent either side of a chunk. Only `text` is billed (measured by
// Narrator against this endpoint, 2026-08-25), so this costs nothing.
const CONTEXT_CHARS = 500;

/** Each non-empty block with its character offset in the joined text. */
function toBlocks(texts) {
  const blocks = [];
  let offset = 0;
  texts.forEach((text, index) => {
    if (!text) return;
    blocks.push({ text, offset, index });
    offset += text.length + 2; // the "\n\n" between blocks
  });
  return blocks;
}

/** Whole-block runs of at most `limit` characters (a block longer than the limit goes alone). */
function toChunks(blocks, limit) {
  const chunks = [];
  let current = null;
  for (const b of blocks) {
    if (!current || current.text.length + 2 + b.text.length > limit) {
      current = { text: b.text, offset: b.offset };
      chunks.push(current);
    } else {
      current.text += '\n\n' + b.text;
    }
  }
  return chunks;
}

/**
 * Walk one chunk's character alignment once → words { w, s, e, o } in
 * joined-text offsets. `o` counts UTF-16 units, as the walker's offsets do,
 * so a character outside the BMP (an emoji) counts two whether the
 * alignment lists it as one entry or two.
 */
function deriveWords(alignment, textOffset, timeOffset, out) {
  const chars = alignment.characters;
  const starts = alignment.character_start_times_seconds;
  const ends = alignment.character_end_times_seconds;
  let word = null;
  let at = 0;
  for (let i = 0; i < chars.length; i++) {
    if (/\s/.test(chars[i])) {
      if (word) { out.push(word); word = null; }
    } else if (!word) {
      word = { w: chars[i], s: starts[i] + timeOffset, e: ends[i] + timeOffset, o: textOffset + at };
    } else {
      word.w += chars[i];
      word.e = ends[i] + timeOffset;
    }
    at += chars[i].length;
  }
  if (word) out.push(word);
  return out;
}

function ms(seconds) {
  return Math.round(seconds * 1000) / 1000;
}

/** Words grouped per block, offsets made block-relative; an empty block keeps an empty list. */
function groupByBlock(words, blocks, count) {
  const grouped = Array.from({ length: count }, () => []);
  let bi = 0;
  for (const w of words) {
    while (bi < blocks.length - 1 && w.o >= blocks[bi + 1].offset) bi++;
    // Milliseconds are as fine as a highlight can show; the record stays small.
    grouped[blocks[bi].index].push({ w: w.w, s: ms(w.s), e: ms(w.e), o: w.o - blocks[bi].offset });
  }
  return grouped;
}

async function ttsChunk({ fetchImpl, apiKey, voice, model, text, prevText, nextText }) {
  const res = await fetchImpl(`${ENDPOINT}${encodeURIComponent(voice)}/with-timestamps?output_format=${OUTPUT_FORMAT}`, {
    method: 'POST',
    headers: { 'xi-api-key': apiKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      text,
      model_id: model,
      ...(prevText ? { previous_text: prevText.slice(-CONTEXT_CHARS) } : {}),
      ...(nextText ? { next_text: nextText.slice(0, CONTEXT_CHARS) } : {}),
    }),
  });
  if (!res.ok) {
    const body = await res.text();
    let detail = '';
    try {
      const parsed = JSON.parse(body).detail;
      detail = (parsed && (parsed.message || parsed.status)) || '';
    } catch { /* not JSON */ }
    if (res.status === 401) throw new Error('ElevenLabs rejected the API key in ELEVENLABS_API_KEY');
    const err = new Error(`ElevenLabs error ${res.status}${detail ? `: ${detail}` : ''}`);
    err.retryable = res.status === 429;
    throw err;
  }
  const data = await res.json();
  if (!data.audio_base64 || !data.alignment) throw new Error('ElevenLabs answered without audio or alignment');
  // Every offset is read off the alignment, so one that does not spell the
  // text sent would put every highlight after it on the wrong word.
  if (!Array.isArray(data.alignment.characters) || data.alignment.characters.join('') !== text) {
    throw new Error('ElevenLabs returned an alignment that does not match the text sent; nothing was written');
  }
  return { audio: Buffer.from(data.audio_base64, 'base64'), alignment: data.alignment };
}

/**
 * Narrate the blocks of one article.
 *   texts: the block texts from narrator-text.js, in order (empty ones allowed)
 *   fetch: injectable for tests; defaults to the global fetch
 */
async function narrate({ blocks: texts, model, voice, fetch: fetchImpl = globalThis.fetch }) {
  const apiKey = process.env.ELEVENLABS_API_KEY;
  if (!apiKey) throw new Error('ELEVENLABS_API_KEY is not set. Export it in this shell; it is never written to a file.');
  const blocks = toBlocks(texts);
  if (!blocks.length) throw new Error('nothing to narrate: every block is empty');
  const chunks = toChunks(blocks, CHUNK_LIMITS[model] || DEFAULT_CHUNK_LIMIT);

  const audio = [];
  const words = [];
  let timeOffset = 0;
  // Sequential on purpose: low ElevenLabs tiers allow about three at once.
  for (let i = 0; i < chunks.length; i++) {
    const request = {
      fetchImpl, apiKey, voice, model,
      text: chunks[i].text,
      prevText: chunks[i - 1] && chunks[i - 1].text,
      nextText: chunks[i + 1] && chunks[i + 1].text,
    };
    let result;
    try {
      result = await ttsChunk(request);
    } catch (err) {
      if (!err.retryable) throw err;
      await new Promise((resolve) => setTimeout(resolve, 5000)); // one backoff retry on 429
      result = await ttsChunk(request);
    }
    audio.push(result.audio);
    deriveWords(result.alignment, chunks[i].offset, timeOffset, words);
    // The chunk's real length is its audio, not its last character's end:
    // trailing silence would otherwise pull every later chunk early. The
    // request asks for mp3_44100_128, constant 128 kbps, so 16,000 bytes a
    // second. Verified by reasoning; confirm on a two-chunk article.
    timeOffset += result.audio.length / MP3_BYTES_PER_SECOND;
  }

  return {
    audio: Buffer.concat(audio),
    blocks: groupByBlock(words, blocks, texts.length),
    duration: Math.round(timeOffset * 100) / 100,
  };
}

module.exports = { narrate, toBlocks, toChunks, deriveWords, groupByBlock };
