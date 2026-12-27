/* @bydefaultstudio/design-system v9.4.1 */
/**
 * Component Purpose: Narrator text walker: the one rule for what is spoken.
 * Author: By Default
 * Created: 2026-12-19
 * Version: 1.0.0
 *
 * Shared by narrator.js in the browser and bd-narrate in Node, so the script
 * sent to the voice and the offsets the player highlights come from the same
 * function and cannot disagree (spec/narrator.md).
 *
 * A spoken block is each [data-narrator-block] inside [data-narrator-article],
 * in page order. Its text is every text node inside it, skipping anything
 * under [aria-hidden="true"], [hidden] or [data-narrator-skip] (and script,
 * style, template, noscript), with runs of whitespace collapsed to one space
 * and the ends trimmed. A <br> or a block-level element nested inside the
 * block counts as whitespace, so "one<br>two" reads "one two". Text hidden
 * only by CSS (display: none, .visually-hidden) is still spoken: there is no
 * layout in Node, so mark it data-narrator-skip. The script is the blocks joined with "\n\n"; its
 * fingerprint is the sha256 of that string (Node only).
 *
 * Usage:
 *   Browser: window.bdNarratorText.blockText(el)   (loads before narrator.js)
 *   Node:    required by bd-narrate and narrator-page.js (module.exports)
 *            const s = text.script(articleEl);       // { blocks, text }
 *            text.fingerprint(s.text);               // hex sha256
 *
 * Layer: core. Has no DOM binding of its own.
 */

(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.bdNarratorText = api;
})(typeof self !== 'undefined' ? self : this, function narratorText() {
  'use strict';

  var VERSION = '1.0.0';
  var BLOCK = '[data-narrator-block]';
  var SKIP = '[aria-hidden="true"], [hidden], [data-narrator-skip], script, style, template, noscript';
  var SPACE = /\s/;
  // Elements that end a word where they open and close, as a line break or a
  // new box does on screen. By tag name, because Node has no layout.
  var BREAKS = {
    BR: true, IMG: true, P: true, DIV: true, LI: true, UL: true, OL: true, DL: true, DT: true, DD: true,
    H1: true, H2: true, H3: true, H4: true, H5: true, H6: true, BLOCKQUOTE: true, PRE: true,
    TABLE: true, TR: true, TD: true, TH: true, FIGURE: true, FIGCAPTION: true, HR: true,
    SECTION: true, ARTICLE: true, ASIDE: true, HEADER: true, FOOTER: true, ADDRESS: true
  };

  // Only this article's blocks: a demo article nested inside it is its own.
  function blocksOf(article) {
    return Array.prototype.filter.call(article.querySelectorAll(BLOCK), function own(el) {
      var owner = el.parentElement && el.parentElement.closest('[data-narrator-article]');
      return !owner || owner === article;
    });
  }

  // Depth-first, in document order. Recursion over childNodes rather than a
  // TreeWalker, so it runs on any DOM, jsdom included, with no NodeFilter.
  // A null in the list is a break (see BREAKS): whitespace with no character.
  function collectTextNodes(el, out) {
    for (var child = el.firstChild; child; child = child.nextSibling) {
      if (child.nodeType === 3) {
        out.push(child);
      } else if (child.nodeType === 1 && !child.matches(SKIP)) {
        var gap = BREAKS[child.tagName.toUpperCase()] === true;
        if (gap) out.push(null);
        collectTextNodes(child, out);
        if (gap) out.push(null);
      }
    }
    return out;
  }

  // The block's spoken text, plus where each of its characters came from:
  // char i of `text` is nodes[i] at offsets[i]. A collapsed space points at
  // the first whitespace character of the run it replaced; a space made by a
  // break points just after the character before it.
  function blockText(el) {
    var textNodes = collectTextNodes(el, []);
    var text = '';
    var nodes = [];
    var offsets = [];
    var pending = null; // a whitespace run waiting for the next visible character

    textNodes.forEach(function walk(node) {
      if (node === null) {
        if (text && !pending) pending = { node: nodes[nodes.length - 1], offset: offsets[offsets.length - 1] + 1 };
        return;
      }
      var data = node.data;
      for (var i = 0; i < data.length; i += 1) {
        if (SPACE.test(data[i])) {
          if (text && !pending) pending = { node: node, offset: i };
          continue;
        }
        if (pending) {
          text += ' ';
          nodes.push(pending.node);
          offsets.push(pending.offset);
          pending = null;
        }
        text += data[i];
        nodes.push(node);
        offsets.push(i);
      }
    });

    return {
      text: text,
      // Character offset → DOM position. `end` is exclusive, as in a Range.
      position: function position(index) {
        if (index < nodes.length) return { node: nodes[index], offset: offsets[index] };
        var last = nodes.length - 1;
        return last < 0 ? null : { node: nodes[last], offset: offsets[last] + 1 };
      },
      // DOM position → character offset: the first character at or after it.
      // Used for click to seek; -1 when the position is outside the block.
      indexOf: function indexOf(node, offset) {
        var seen = false;
        for (var i = 0; i < nodes.length; i += 1) {
          if (nodes[i] !== node) {
            if (seen) return i;
            continue;
          }
          seen = true;
          if (offsets[i] >= offset) return i;
        }
        return seen ? nodes.length - 1 : -1;
      }
    };
  }

  function script(article) {
    var blocks = blocksOf(article).map(function textOf(el) { return blockText(el).text; });
    return { blocks: blocks, text: blocks.join('\n\n') };
  }

  // Node only. The browser checks the same hash with SubtleCrypto (narrator.js).
  function fingerprint(text) {
    return require('crypto').createHash('sha256').update(text, 'utf8').digest('hex');
  }

  return {
    VERSION: VERSION,
    BLOCK: BLOCK,
    SKIP: SKIP,
    blocksOf: blocksOf,
    blockText: blockText,
    script: script,
    fingerprint: fingerprint
  };
});
