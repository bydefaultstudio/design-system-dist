/* @bydefaultstudio/design-system v9.4.0 */
/**
 * byte-range.mjs: answer a Range request for audio and video.
 *
 * Workers static assets return the whole file to a Range request (200, no
 * Content-Range). A browser then cannot seek in a narration: Chrome restarts
 * it from 0:00 on a skip or a scrub, and Safari on iOS may not play it at all.
 * The gate passes media responses through here; everything else is untouched.
 * The files are small (a narration is a few hundred kilobytes), so the slice is
 * taken from the whole body in memory.
 */

const MEDIA = /^(audio|video)\//;

// "bytes=0-99", "bytes=100-" or "bytes=-100"; one range only (players ask for one).
export function parseRange(header, size) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(String(header || '').trim());
  if (!match || (match[1] === '' && match[2] === '')) return null;
  let start;
  let end;
  if (match[1] === '') {
    start = Math.max(0, size - Number(match[2]));
    end = size - 1;
  } else {
    start = Number(match[1]);
    end = match[2] === '' ? size - 1 : Math.min(Number(match[2]), size - 1);
  }
  if (start >= size || start > end) return { unsatisfiable: true };
  return { start, end };
}

export async function withByteRange(request, response) {
  if (response.status !== 200 || !MEDIA.test(response.headers.get('content-type') || '')) return response;
  const range = request.method === 'GET' && request.headers.get('range');
  if (!range) {
    const headers = new Headers(response.headers);
    headers.set('accept-ranges', 'bytes');
    return new Response(response.body, { status: 200, headers });
  }
  const body = await response.arrayBuffer();
  const size = body.byteLength;
  const parsed = parseRange(range, size);
  const headers = new Headers(response.headers);
  headers.set('accept-ranges', 'bytes');
  if (!parsed) return new Response(body, { status: 200, headers });
  if (parsed.unsatisfiable) {
    headers.set('content-range', 'bytes */' + size);
    headers.delete('content-length');
    return new Response(null, { status: 416, headers });
  }
  headers.set('content-range', 'bytes ' + parsed.start + '-' + parsed.end + '/' + size);
  headers.set('content-length', String(parsed.end - parsed.start + 1));
  return new Response(body.slice(parsed.start, parsed.end + 1), { status: 206, headers });
}
