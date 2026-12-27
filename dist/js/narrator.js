/* @bydefaultstudio/design-system v9.4.1 */
/**
 * Component Purpose: Narrator: a player that reads an article aloud and highlights what it is saying.
 * Author: By Default
 * Created: 2026-12-19
 * Version: 1.0.0
 *
 * Ported from the Narrator app's reader (sync engine, click to seek, follow
 * along with a return pill, speed menu, Media Session). What changed on the
 * way: spoken blocks are marked with data-narrator-block rather than being
 * every child of the article, and word highlighting uses the CSS
 * Custom Highlight API instead of wrapping words in spans, so the article's
 * DOM (links, bold, inline code) is never touched.
 *
 * Usage:
 *   <div class="narrator" data-narrator data-narrator-src="/narration/slug.json"
 *        data-shade="on" data-dim="off" data-word="on"></div>
 *   <article data-narrator-article>
 *     <p data-narrator-block>…</p>
 *   </article>
 *
 * The record (bd-narrate writes it): { version, fingerprint, audio, duration,
 * blocks: [[{ w, s, e, o }]] }. Block i is the i-th [data-narrator-block];
 * o is the word's character offset in narrator-text.js's text of its block.
 * The player stays hidden until a record loads whose block count matches.
 *
 * One player per page: the highlights are page-wide CSS.highlights entries,
 * so a second player warns in the console and shares them.
 *
 * Layer: core. Load it with narrator-text.js (before this), dropdown.js and
 * narrator.css (spec/narrator.md).
 */

(function () {
  'use strict';

  var VERSION = '1.0.0';
  var SELECTOR = '[data-narrator]';
  var ARTICLE = '[data-narrator-article]';
  var SPEEDS = [1, 1.25, 1.5, 1.75, 2];
  var SKIP_SECONDS = 15;
  var STORE = 'bd-narrator-';

  var SETTINGS = {
    // Five switches (Figma, Approved): shade and dim can both be on.
    shade: { label: 'Shade the paragraph', hint: 'Tints the paragraph being read', options: [['on'], ['off']], fallback: 'on', toggle: true },
    dim: { label: 'Dim the rest', hint: 'Fades the text around it', options: [['on'], ['off']], fallback: 'off', toggle: true },
    word: { label: 'Highlight each word', hint: 'Marks each word as it is spoken', options: [['on'], ['off']], fallback: 'on', toggle: true },
    follow: { label: 'Scroll with the voice', hint: 'Keeps the paragraph being read in view', options: [['on'], ['off']], fallback: 'on', toggle: true }
  };

  // Smooth scrolling emits scroll events for a while; anything inside this
  // window is ours, not the reader's. scrollend ends it early where it exists.
  var PROGRAMMATIC_SCROLL_MS = 1200;

  // Click to seek waits this long, so the first click of a double or triple
  // click (selecting a word or a line) never seeks.
  var CLICK_DELAY_MS = 250;

  // Keys that scroll the page when focus is not in a control.
  var SCROLL_KEYS = ['PageUp', 'PageDown', ' ', 'ArrowUp', 'ArrowDown', 'Home', 'End'];
  var CONTROLS = 'input, textarea, select, button, [contenteditable]';

  // Click to seek leaves these to do their own job.
  var INTERACTIVE = 'a, button, input, select, textarea, label, summary, [role="button"], [role="link"], [tabindex], [contenteditable]';

  // Each message has its icon and tone (Figma 69). They stay in the player
  // until fixed; no toasts.
  var MESSAGES = {
    load: { text: 'The narration didn\u2019t load. Reload the page to try again.', icon: 'close-circled', tone: 'danger' },
    play: { text: 'The narration couldn\u2019t start. Press play to try again.', icon: 'warning', tone: 'danger' },
    offline: { text: 'You\u2019re offline. Narration needs a connection.', icon: 'cloud-offline', tone: 'quiet' },
    offlinePlaying: { text: 'You\u2019re offline. Press play when you\u2019re back.', icon: 'cloud-offline', tone: 'quiet' }
  };

  // A saved place is offered back ("Continue listening") only away from the
  // very start and end.
  var RESUME_MARGIN = 5;
  var STALL_MESSAGE_MS = 5000;

  // Brand icons (assets/images/svg-icons), drawn here because the player is
  // built by script. A site's own icon set wins when it supplies one.
  var ICONS = {
    'play-filled': '<svg width="100%" height="100%" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M19 11.1357V12.8643L7.50391 20L6 19V5L7.50391 4L19 11.1357Z" fill="currentColor"/></svg>',
    'pause-filled': '<svg width="100%" height="100%" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M13 19V5H19V19H13ZM5 19V5H11V19H5Z" fill="currentColor"/></svg>',
    'skip-back-15': '<svg width="100%" height="100%" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M13.207 2.20703L12.2959 3.11816C11.9708 3.44373 12.2021 3.99011 12.6611 4.02344C17.323 4.3619 21 8.25178 21 13C21 17.9706 16.9706 22 12 22C7.02944 22 3 17.9706 3 13C3 10.6295 3.9171 8.47363 5.41504 6.86621L6.77637 8.34082C5.67175 9.57839 5 11.2106 5 13C5 16.866 8.13401 20 12 20C15.866 20 19 16.866 19 13C19 9.33434 16.1823 6.32725 12.5947 6.02539C12.1605 5.98885 11.9413 6.52663 12.249 6.83496L13.207 7.79297L11.793 9.20703L7.58594 5L11.793 0.792969L13.207 2.20703Z" fill="currentColor"/><path d="M16.1738 10.04V11.5098L16.1338 11.5498H13.7637C13.5237 11.5498 13.3633 11.7102 13.3633 11.9502V11.9697C13.3633 12.2097 13.5237 12.3701 13.7637 12.3701H14.2734C15.8234 12.3701 16.6338 13.25 16.6338 14.6699C16.6338 16.0799 15.8232 17.1504 14.0732 17.1504C12.3636 17.1503 11.5637 16.1502 11.5635 15.1104L11.6035 15.0703L13.2236 15.0801L13.2637 15.1201C13.3537 15.42 13.6536 15.6299 14.0635 15.6299C14.6035 15.6299 14.8936 15.2595 14.8936 14.7695C14.8934 14.2897 14.6433 13.8897 14.0635 13.8896H13.8633C13.5435 13.8897 13.3634 14.0699 13.3633 14.3896V14.4697L13.3232 14.5098H11.7031L11.6631 14.4697V10.04L11.7031 10H16.1338L16.1738 10.04Z" fill="currentColor"/><path d="M10.3213 10.04V16.96L10.2812 17H8.66113L8.62109 16.96V13.2305C8.62109 12.9105 8.44109 12.7305 8.12109 12.7305H7.33105L7.29102 12.6904V11.1201L7.33105 11.0801H8.40137L8.44141 11.04V10.04L8.48145 10H10.2812L10.3213 10.04Z" fill="currentColor"/></svg>',
    'skip-forward-15': '<svg width="100%" height="100%" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M16.4141 5L12.207 9.20703L10.793 7.79297L11.751 6.83496C12.0587 6.52663 11.8395 5.98885 11.4053 6.02539C7.81766 6.32725 5 9.33434 5 13C5 16.866 8.13401 20 12 20C15.866 20 19 16.866 19 13C19 11.2106 18.3282 9.57839 17.2236 8.34082L18.585 6.86621C20.0829 8.47363 21 10.6295 21 13C21 17.9706 16.9706 22 12 22C7.02944 22 3 17.9706 3 13C3 8.25178 6.67698 4.3619 11.3389 4.02344C11.7979 3.99011 12.0292 3.44373 11.7041 3.11816L10.793 2.20703L12.207 0.792969L16.4141 5Z" fill="currentColor"/><path d="M16.1738 10.04V11.5098L16.1338 11.5498H13.7637C13.5237 11.5498 13.3633 11.7102 13.3633 11.9502V11.9697C13.3633 12.2097 13.5237 12.3701 13.7637 12.3701H14.2734C15.8234 12.3701 16.6338 13.25 16.6338 14.6699C16.6338 16.0799 15.8232 17.1504 14.0732 17.1504C12.3636 17.1503 11.5637 16.1502 11.5635 15.1104L11.6035 15.0703L13.2236 15.0801L13.2637 15.1201C13.3537 15.42 13.6536 15.6299 14.0635 15.6299C14.6035 15.6299 14.8936 15.2595 14.8936 14.7695C14.8934 14.2897 14.6433 13.8897 14.0635 13.8896H13.8633C13.5435 13.8897 13.3634 14.0699 13.3633 14.3896V14.4697L13.3232 14.5098H11.7031L11.6631 14.4697V10.04L11.7031 10H16.1338L16.1738 10.04Z" fill="currentColor"/><path d="M10.3213 10.04V16.96L10.2812 17H8.66113L8.62109 16.96V13.2305C8.62109 12.9105 8.44109 12.7305 8.12109 12.7305H7.33105L7.29102 12.6904V11.1201L7.33105 11.0801H8.40137L8.44141 11.04V10.04L8.48145 10H10.2812L10.3213 10.04Z" fill="currentColor"/></svg>',
    'close-circled': '<svg width="100%" height="100%" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M18 7.40039L14.8145 10.5859C14.0334 11.367 14.0334 12.633 14.8145 13.4141L18 16.5996L16.5996 18L13.4141 14.8145C12.633 14.0334 11.367 14.0334 10.5859 14.8145L7.40039 18L6 16.5996L9.18555 13.4141C9.9666 12.633 9.9666 11.367 9.18555 10.5859L6 7.40039L7.40039 6L10.5859 9.18555C11.367 9.9666 12.633 9.9666 13.4141 9.18555L16.5996 6L18 7.40039Z" fill="currentColor"/><path fill-rule="evenodd" clip-rule="evenodd" d="M12 0C18.6274 0 24 5.37258 24 12C24 18.6274 18.6274 24 12 24C5.37258 24 0 18.6274 0 12C0 5.37258 5.37258 0 12 0ZM12 2C6.47715 2 2 6.47715 2 12C2 17.5228 6.47715 22 12 22C17.5228 22 22 17.5228 22 12C22 6.47715 17.5228 2 12 2Z" fill="currentColor"/></svg>',
    'warning': '<svg width="100%" height="100%" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M13 16V18H11V16H13Z" fill="currentColor"/><path d="M13 14H11V10H13V14Z" fill="currentColor"/><path fill-rule="evenodd" clip-rule="evenodd" d="M23 21H1L12 2L23 21ZM12.8652 7.49512C12.4801 6.82991 11.5199 6.82991 11.1348 7.49512L5.34375 17.499C4.95794 18.1656 5.43888 18.9998 6.20898 19H17.791C18.5611 18.9998 19.0421 18.1656 18.6562 17.499L12.8652 7.49512Z" fill="currentColor"/></svg>',
    'arrow-up': '<svg width="100%" height="100%" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M11 20V10.2392C11 9.34831 9.92286 8.90214 9.29289 9.53211L5.4 13.425L4 12L12 4L20 12L18.6 13.425L14.7071 9.53211C14.0771 8.90214 13 9.34831 13 10.2392V20H11Z" fill="currentColor"/></svg>',
    'arrow-down': '<svg width="100%" height="100%" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M11 4V13.7608C11 14.6517 9.92286 15.0979 9.29289 14.4679L5.4 10.575L4 12L12 20L20 12L18.6 10.575L14.7071 14.4679C14.0771 15.0979 13 14.6517 13 13.7608V4H11Z" fill="currentColor"/></svg>',
    'replay': '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" width="100%" height="100%"><path d="M11.0023 2.20117L10.2836 3.27051C10.0272 3.65246 10.359 4.14428 10.8158 4.08887C15.4557 3.52455 19.8118 6.63444 20.725 11.2939C21.6808 16.1716 18.5019 20.9004 13.6244 21.8564C8.74672 22.8122 4.0169 19.6334 3.06091 14.7559C2.60507 12.4296 3.09048 10.1369 4.25134 8.27148L5.87146 9.45703C5.02544 10.8839 4.67971 12.6151 5.0238 14.3711C5.76733 18.1648 9.44586 20.6379 13.2396 19.8945C17.0333 19.1511 19.5064 15.4725 18.7631 11.6787C18.0582 8.08156 14.7147 5.67291 11.1361 6.06641C10.703 6.11405 10.5913 6.68335 10.9525 6.92676L12.0765 7.68262L10.9603 9.34277L6.02283 6.02246L9.34314 1.08496L11.0023 2.20117Z" fill="currentColor"/><path d="M15.0004 13L10.0004 16V10L15.0004 13Z" fill="currentColor"/></svg>',
    'cloud-offline': '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" width="100%" height="100%"><path d="M22 21.5859L20.5859 23L17.5859 20H6.5C3.46243 20 1 17.5376 1 14.5C1 11.5719 3.28811 9.17854 6.17383 9.00977C6.20022 8.89729 6.22959 8.78594 6.26172 8.67578L1 3.41406L2.41406 2L22 21.5859ZM6.5 11C4.567 11 3 12.567 3 14.5C3 16.433 4.567 18 6.5 18H14.3788C14.8243 18 15.0474 17.4614 14.7324 17.1464L9.17172 11.5858C8.79665 11.2107 8.28794 11 7.75751 11H6.5Z" fill-rule="evenodd" clip-rule="evenodd" fill="currentColor"/><path d="M12.5 4C16.0899 4 19 6.91015 19 10.5V11.0283C21.2499 11.2771 23 13.1838 23 15.5C23 16.683 22.5423 17.7583 21.7959 18.5615L20.3789 17.1445C20.7642 16.7047 21 16.1306 21 15.5C21 14.1193 19.8807 13 18.5 13H17V10.5C17 8.01472 14.9853 6 12.5 6C11.5729 6 10.7111 6.28016 9.99512 6.76074L8.56348 5.3291C9.65577 4.49562 11.0196 4 12.5 4Z" fill="currentColor"/></svg>',
    'close': '<svg width="100%" height="100%" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M7.4 18L6 16.6L9.18579 13.4142C9.96684 12.6332 9.96684 11.3668 9.18579 10.5858L6 7.4L7.4 6L10.5858 9.18579C11.3668 9.96684 12.6332 9.96684 13.4142 9.18579L16.6 6L18 7.4L14.8142 10.5858C14.0332 11.3668 14.0332 12.6332 14.8142 13.4142L18 16.6L16.6 18L13.4142 14.8142C12.6332 14.0332 11.3668 14.0332 10.5858 14.8142L7.4 18Z" fill="currentColor"/></svg>',
    'chevron-down': '<svg width="100%" height="100%" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 16.4L6 10.4L7.4 9L10.5858 12.1858C11.3668 12.9668 12.6332 12.9668 13.4142 12.1858L16.6 9L18 10.4L12 16.4Z" fill="currentColor"/></svg>',
    'sliders': '<svg width="100%" height="100%" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path fill-rule="evenodd" clip-rule="evenodd" d="M11 15H22V17H11V19H5V17H2V15H5V13H11V15ZM7 17H9V15H7V17Z" fill="currentColor"/><path fill-rule="evenodd" clip-rule="evenodd" d="M19 7H22V9H19V11H13V9H2V7H13V5H19V7ZM15 9H17V7H15V9Z" fill="currentColor"/></svg>',
    'sound-on': '<svg width="100%" height="100%" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M14 2.98535C17.7763 4.24145 20.5 7.80184 20.5 12C20.5 16.1981 17.7761 19.7575 14 21.0137V18.873C16.6483 17.7155 18.5 15.0751 18.5 12C18.5 8.92479 16.6485 6.28347 14 5.12598V2.98535Z" fill="currentColor"/><path fill-rule="evenodd" clip-rule="evenodd" d="M12 20L6.66699 16H3V8H6.66699L12 4V20ZM10 8.99902C9.99983 8.5871 9.52974 8.35238 9.2002 8.59961L7.33301 10H6C5.44772 10 5 10.4477 5 11V13C5 13.5523 5.44772 14 6 14H7.33301L9.2002 15.4004C9.5298 15.6473 10 15.4119 10 15V8.99902Z" fill="currentColor"/><path d="M14 7.39062C15.5048 8.37203 16.5 10.0694 16.5 12C16.5 13.9304 15.5046 15.627 14 16.6084V7.39062Z" fill="currentColor"/></svg>',
    'sound-low': '<svg width="100%" height="100%" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path fill-rule="evenodd" clip-rule="evenodd" d="M14 7.39062C15.5048 8.37203 16.5 10.0694 16.5 12C16.5 13.9304 15.5046 15.627 14 16.6084V7.39062Z" fill="currentColor"/><path fill-rule="evenodd" clip-rule="evenodd" d="M12 20L6.66699 16H3V8H6.66699L12 4V20ZM7.33301 10H6C5.44772 10 5 10.4477 5 11V13C5 13.5523 5.44772 14 6 14H7.33301L9.20002 15.4001C9.52965 15.6473 10 15.4121 10 15.0001V8.99924C10 8.58718 9.52954 8.352 9.19993 8.59929L7.33301 10Z" fill="currentColor"/></svg>',
    'sound-off': '<svg width="100%" height="100%" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path fill-rule="evenodd" clip-rule="evenodd" d="M21.7031 21.2969L20.293 22.707L16.9707 19.3848C16.0951 20.0931 15.0921 20.6504 14 21.0137V18.873C14.5538 18.631 15.0714 18.3222 15.5459 17.96L12 14.4141V20L6.66699 16H3V8H5.58594L1.29297 3.70703L2.70312 2.29688L21.7031 21.2969ZM6 10C5.44772 10 5 10.4477 5 11V13C5 13.5523 5.44772 14 6 14H7.33301L9.2002 15.4004C9.52981 15.6473 10 15.4119 10 15V12.4141L7.58594 10H6Z" fill="currentColor"/><path d="M14 2.98535C17.7763 4.24145 20.5 7.80184 20.5 12C20.5 13.5314 20.1356 14.9766 19.4912 16.2568L17.9795 14.7451C18.315 13.8952 18.5 12.9695 18.5 12C18.5 8.92479 16.6485 6.28347 14 5.12598V2.98535Z" fill="currentColor"/><path d="M14 7.39062C15.5048 8.37203 16.5 10.0694 16.5 12C16.5 12.3925 16.4564 12.7747 16.3779 13.1436L14 10.7656V7.39062Z" fill="currentColor"/><path d="M12 8.76562L9.27637 6.04199L12 4V8.76562Z" fill="currentColor"/></svg>',
    'check': '<svg width="100%" height="100%" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M21 7.41406L10 18.4141L4 12.4141L5.41406 11L8.58594 14.1719C9.36695 14.9527 10.6331 14.9527 11.4141 14.1719L19.5859 6L21 7.41406Z" fill="currentColor"/></svg>'
  };

  // Players bound on this page, released on bd:before-nav.
  var players = [];
  var nextId = 0;
  var reducedMotion = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  // The phone layout: a bar docked to the bottom, settings in a drawer above
  // it (narrator.css, the same query). A short screen keeps the card.
  var barLayout = window.matchMedia ? window.matchMedia('(pointer: coarse) and (max-width: 47.99rem) and (min-height: 30.01rem)') : { matches: false };
  // A swipe down the handle this far closes the drawer.
  var SWIPE_CLOSE_PX = 48;

  //
  //------- Utilities -------//
  //

  function subjectsIn(root) {
    var scope = root || document;
    return scope.matches && scope.matches(SELECTOR)
      ? [scope]
      : scope.querySelectorAll(SELECTOR);
  }

  function icon(name) {
    var own = window.bdIcons && window.bdIcons[name];
    var svg = own || ICONS[name];
    return svg ? '<span class="svg-icn" data-icon="' + name + '" aria-hidden="true">' + svg + '</span>' : '';
  }

  // Every storage access can throw (private windows, blocked site data).
  function readSetting(key) {
    try { return window.localStorage.getItem(STORE + key); } catch (err) { return null; }
  }

  function removeSetting(key) {
    try { window.localStorage.removeItem(STORE + key); } catch (err) { /* nothing stored, nothing lost */ }
  }

  function writeSetting(key, value) {
    try { window.localStorage.setItem(STORE + key, String(value)); } catch (err) { /* not remembered, still applied */ }
  }

  function hasHighlights() {
    return !!(window.CSS && window.CSS.highlights && typeof window.Highlight === 'function');
  }

  function formatTime(seconds) {
    var s = Math.max(0, Math.floor(seconds || 0));
    var h = Math.floor(s / 3600);
    var m = Math.floor((s % 3600) / 60);
    var ss = String(s % 60).padStart(2, '0');
    return h ? h + ':' + String(m).padStart(2, '0') + ':' + ss : m + ':' + ss;
  }

  // Spelled out for the scrubber's aria-valuetext, as BD Video does:
  // "1 minute 23 seconds", not "1:23".
  // "4 min 56 s", the before-play row's length.
  function formatLength(seconds) {
    var whole = Math.round(seconds);
    var m = Math.floor(whole / 60);
    var sec = whole % 60;
    return (m ? m + ' min ' : '') + sec + ' s';
  }

  function formatTimeText(seconds) {
    var s = Math.max(0, Math.floor(seconds || 0));
    var mins = Math.floor(s / 60);
    var secs = s % 60;
    var text = secs + ' second' + (secs !== 1 ? 's' : '');
    return mins ? mins + ' minute' + (mins !== 1 ? 's' : '') + ' ' + text : text;
  }

  // The spoken article: the one holding the player, else the nearest one
  // found walking up from it.
  function articleFor(root) {
    // The contract: the player sits immediately before its article.
    var next = root.nextElementSibling;
    if (next && next.matches(ARTICLE)) return next;
    var own = root.closest(ARTICLE);
    if (own) return own;
    for (var el = root.parentElement; el; el = el.parentElement) {
      var found = el.querySelector(ARTICLE);
      if (found) return found;
    }
    return null;
  }

  // The last item whose `key` is at or before `value` (both lists are sorted).
  function lastAtOrBefore(list, value, key) {
    var lo = 0;
    var hi = list.length - 1;
    var ans = 0;
    while (lo <= hi) {
      var mid = (lo + hi) >> 1;
      if (key(list[mid]) <= value) { ans = mid; lo = mid + 1; } else { hi = mid - 1; }
    }
    return ans;
  }

  function startOf(word) { return word.s; }
  function offsetOf(word) { return word.o; }

  // A block's start is its first word's. A block with no words takes the
  // start of the next block that has some (Infinity after the last), so the
  // starts stay sorted and a tie resolves to the block with words: an empty
  // block is never the speaking one.
  function blockStarts(blocks) {
    var starts = new Array(blocks.length);
    var next = Infinity;
    for (var i = blocks.length - 1; i >= 0; i -= 1) {
      if (blocks[i].length) next = blocks[i][0].s;
      starts[i] = next;
    }
    return starts;
  }

  //
  //------- Player card -------//
  //

  function menuItem(value, label, role) {
    return '<button class="dropdown-item" role="' + role + '" type="button" data-value="' + value + '" aria-checked="false">' +
      '<span class="dropdown-checkmark">' + icon('check') + '</span><span>' + label + '</span></button>';
  }

  // The settings panel: five Mono switches, each with its hint. A
  // non-modal panel the settings button opens and closes: anchored to the
  // button on desktop, docked above the bar on a phone. Speed is its own
  // dropdown in every layout.
  function toggleRow(id, key) {
    var setting = SETTINGS[key];
    var input = id + '-drawer-' + key;
    return '<div class="form-toggle narrator-drawer-toggle-row" data-variant="mono">' +
      '<span class="narrator-toggle-text"><label for="' + input + '">' + setting.label + '</label>' +
        '<span class="dropdown-desc" id="' + input + '-hint">' + setting.hint + '</span></span>' +
      '<input type="checkbox" role="switch" id="' + input + '" data-narrator-drawer="' + key + '" aria-describedby="' + input + '-hint">' +
    '</div>';
  }

  function buildDrawer(id) {
    return '<div class="narrator-drawer" id="' + id + '-drawer" role="group" aria-labelledby="' + id + '-drawer-title" hidden>' +
      '<div class="narrator-drawer-handle" aria-hidden="true"></div>' +
      '<p class="narrator-drawer-title" id="' + id + '-drawer-title">While it reads</p>' +
      toggleRow(id, 'shade') +
      toggleRow(id, 'dim') +
      toggleRow(id, 'word') +
      toggleRow(id, 'follow') +
      // Stop listening (Erlen, 20 Dec 2026): an action, not a setting, so a
      // button, worded apart from the settings button's close.
      '<button type="button" class="button narrator-stop" data-variant="faded" data-narrator-part="stop">Stop listening</button>' +
    '</div>';
  }

  function buildCard(root, id) {
    root.innerHTML =
      '<div class="narrator-card" role="region" aria-label="Listen to this article">' +
        '<div class="narrator-scrub">' +
          '<span class="narrator-time" data-narrator-part="elapsed" aria-hidden="true">0:00</span>' +
          '<input class="narrator-scrubber" type="range" min="0" max="0" step="any" value="0" aria-label="Seek">' +
          '<span class="narrator-time" data-narrator-part="total" aria-hidden="true">0:00</span>' +
        '</div>' +
        '<div class="narrator-controls">' +
          '<div class="narrator-volume" data-narrator-part="volume">' +
            '<button type="button" class="button" data-variant="transparent" data-icon-only data-narrator-part="mute" aria-label="Mute">' + icon('sound-on') + '</button>' +
            '<div class="narrator-volume-panel" id="' + id + '-volume">' +
              '<input class="narrator-volume-slider" type="range" min="0" max="100" step="5" value="100" aria-label="Volume" aria-valuetext="100%">' +
            '</div>' +
          '</div>' +
          '<div class="narrator-transport">' +
            '<button type="button" class="button narrator-skip" data-variant="transparent" data-icon-only data-narrator-part="back" aria-label="Back ' + SKIP_SECONDS + ' seconds">' + icon('skip-back-15') + '</button>' +
            '<button type="button" class="button narrator-play" data-icon-only data-narrator-part="play" aria-label="Play">' + icon('play-filled') + '</button>' +
            // The before-play row's words (desktop, until the first play).
            '<span class="narrator-intro" aria-hidden="true">' +
              '<span class="narrator-intro-title">Listen to this article</span>' +
              '<span class="narrator-intro-length" data-narrator-part="length"></span>' +
            '</span>' +
            '<button type="button" class="button narrator-skip" data-variant="transparent" data-icon-only data-narrator-part="forward" aria-label="Forward ' + SKIP_SECONDS + ' seconds">' + icon('skip-forward-15') + '</button>' +
          '</div>' +
          '<div class="narrator-options">' +
            '<div class="dropdown" data-placement="bottom-end" data-narrator-part="speed" data-narrator-speed>' +
              '<button class="dropdown-trigger button" type="button" data-variant="transparent" data-size="small" aria-haspopup="true" aria-expanded="false" aria-label="Playback speed, 1×">' +
                '<span class="narrator-speed-label">1×</span>' + icon('chevron-down') +
              '</button>' +
              '<div class="dropdown-menu" role="menu">' +
                SPEEDS.map(function speedItem(rate) { return menuItem(String(rate), rate + '×', 'menuitemradio'); }).join('') +
              '</div>' +
            '</div>' +
            '<button type="button" class="button narrator-drawer-toggle" data-variant="transparent" data-icon-only data-narrator-part="drawer-toggle" aria-expanded="false" aria-controls="' + id + '-drawer" aria-label="Narration settings">' + icon('sliders') + '</button>' +
          '</div>' +
        '</div>' +
        '<p class="narrator-status visually-hidden" role="status" data-narrator-part="status"><span class="narrator-status-icon"></span><span class="narrator-status-text" id="' + id + '-status"></span></p>' +
        buildDrawer(id) +
        '<button type="button" class="button narrator-return" data-size="small" data-narrator-part="return" hidden>' + icon('arrow-down') + '<span>Back to the voice</span></button>' +
      '</div>';
  }

  function part(player, name) {
    return player.root.querySelector('[data-narrator-part="' + name + '"]');
  }

  function checkItem(menu, value) {
    Array.prototype.forEach.call(menu.querySelectorAll('[role="menuitemradio"]'), function mark(item) {
      var on = item.getAttribute('data-value') === String(value);
      item.setAttribute('aria-checked', String(on));
      item.classList.toggle('is-selected', on);
    });
  }

  //
  //------- Settings -------//
  //

  function applySetting(player, key, value, remember) {
    var setting = SETTINGS[key];
    var allowed = setting.options.some(function known(pair) { return pair[0] === value; });
    if (!allowed) value = setting.fallback;
    if (key === 'word' && !player.highlights) value = 'off';
    player.settings[key] = value;
    if (remember) writeSetting(key, value);
    syncDrawer(player, key, value);

    if (key === 'shade' || key === 'dim') player.article.toggleAttribute('data-narrator-' + key, value === 'on');
    if (key === 'word') paintText(player);
    if (key === 'follow') {
      player.following = value === 'on';
      hidePill(player);
      if (player.following) scrollToActive(player);
    }
  }

  function setSpeed(player, rate, remember) {
    if (SPEEDS.indexOf(rate) === -1) rate = 1;
    // A new src resets playbackRate to defaultPlaybackRate, and the record
    // loads after the stored speed is applied: set both, or it is lost.
    player.audio.defaultPlaybackRate = rate;
    player.audio.playbackRate = rate;
    if (remember) writeSetting('speed', rate);
    var speed = part(player, 'speed');
    speed.querySelector('.narrator-speed-label').textContent = rate + '×';
    speed.querySelector('.dropdown-trigger').setAttribute('aria-label', 'Playback speed, ' + rate + '×');
    Array.prototype.forEach.call(player.root.querySelectorAll('[data-narrator-speed]'), function markSpeed(menu) { checkItem(menu, rate); });
  }

  //
  //------- Settings panel -------//
  //

  function syncDrawer(player, key, value) {
    var input = player.root.querySelector('[data-narrator-drawer="' + key + '"]');
    if (input) input.checked = value === 'on';
  }

  function onDrawerChange(player, event) {
    var input = event.target;
    var key = input.getAttribute && input.getAttribute('data-narrator-drawer');
    if (!key) return;
    applySetting(player, key, input.checked ? 'on' : 'off', true);
  }

  // The settings button is the panel's toggle: its icon, name and
  // fill change while it is open. Closing hands focus back to it.
  function setDrawer(player, open) {
    var drawer = part(player, 'drawer-toggle').getAttribute('aria-controls');
    var panel = document.getElementById(drawer);
    var toggle = part(player, 'drawer-toggle');
    var wasInside = panel.contains(document.activeElement);
    panel.hidden = !open;
    panel.classList.remove('is-below');
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? 'Close settings' : 'Narration settings');
    toggle.setAttribute('data-variant', open ? 'faded' : 'transparent');
    toggle.innerHTML = icon(open ? 'close' : 'sliders');
    if (open) part(player, 'return').hidden = true; // it would sit on the drawer
    document.removeEventListener('pointerdown', player.listeners.panelOutside, true);
    if (open && !barLayout.matches) {
      placePanel(player);
      document.addEventListener('pointerdown', player.listeners.panelOutside, true);
    }
    if (!open && wasInside) toggle.focus();
  }

  // Desktop: the panel's right edge meets the button's, 8px above its top
  // (measured from the card, which positions it); below it when there is no
  // room above.
  // It opens on the side with more room, capped to that room (it scrolls
  // inside), and never wider than the space left of the button's right edge.
  function placePanel(player) {
    var toggle = part(player, 'drawer-toggle');
    var panel = document.getElementById(toggle.getAttribute('aria-controls'));
    var cardEl = toggle.closest('.narrator-card');
    var card = cardEl.getBoundingClientRect();
    var button = toggle.getBoundingClientRect();
    var margin = 16;
    // Measured from the card's padding box, which positions it; the gap is CSS's.
    panel.style.setProperty('--narrator-panel-right', (card.right - cardEl.clientLeft - button.right) + 'px');
    panel.style.setProperty('--narrator-panel-bottom', (card.bottom - cardEl.clientTop - button.top) + 'px');
    panel.style.setProperty('--narrator-panel-top', (button.bottom - card.top - cardEl.clientTop) + 'px');
    panel.style.setProperty('--narrator-panel-max-width', Math.max(0, button.right - margin) + 'px');
    var above = button.top - (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--scroll-offset')) || 0);
    var below = window.innerHeight - button.bottom;
    var flip = panel.scrollHeight > above - margin && below > above;
    panel.classList.toggle('is-below', flip);
    panel.style.setProperty('--narrator-panel-max-height', Math.max(160, (flip ? below : above) - margin * 2) + 'px');
  }

  function drawerOpen(player) {
    return part(player, 'drawer-toggle').getAttribute('aria-expanded') === 'true';
  }

  // Swiping the handle down closes the drawer; the drawer follows the
  // finger, and springs back when the swipe is short.
  function bindDrawerSwipe(player) {
    var handle = player.root.querySelector('.narrator-drawer-handle');
    var drawer = handle.parentNode;
    var startY = null;
    function settle() {
      startY = null;
      drawer.style.transform = '';
    }
    handle.addEventListener('pointerdown', function handleSwipeStart(event) {
      startY = event.clientY;
      handle.setPointerCapture(event.pointerId);
    });
    handle.addEventListener('pointermove', function handleSwipeMove(event) {
      if (startY === null) return;
      drawer.style.transform = 'translateY(' + Math.max(0, event.clientY - startY) + 'px)';
    });
    handle.addEventListener('pointerup', function handleSwipeEnd(event) {
      var close = startY !== null && event.clientY - startY > SWIPE_CLOSE_PX;
      settle();
      if (close) setDrawer(player, false);
    });
    handle.addEventListener('pointercancel', settle);
  }


  // On the docs site the main column is a size container, which traps a
  // fixed child in it: the bar moves to <body> while the layout is the bar,
  // leaving a slot to come back to, so it docks to the screen.
  function placeRoot(player) {
    var root = player.root;
    var focused = root.contains(document.activeElement) ? document.activeElement : null;
    // Before play the phone shows the row in the article: no bar until play.
    var bar = barLayout.matches && root.classList.contains('is-opened');
    if (bar && !player.placeholder) {
      // The row's place is held by an outlined slot of its height, so the
      // text does not jump when the player leaves for the bar.
      player.placeholder = document.createElement('div');
      player.placeholder.className = 'narrator-slot';
      player.placeholder.style.setProperty('--narrator-slot-height', (player.rowHeight || 0) + 'px');
      player.placeholder.innerHTML = '<p>Playing in the player below</p>';
      root.parentNode.insertBefore(player.placeholder, root);
      document.body.appendChild(root);
      if (drawerOpen(player)) setDrawer(player, false); // a desktop panel's state is not the drawer's
    } else if (!bar && player.placeholder) {
      player.placeholder.parentNode.replaceChild(root, player.placeholder);
      player.placeholder = null;
      // The drawer closes on the way: focus inside it goes to its button.
      if (focused && focused.closest('.narrator-drawer')) focused = part(player, 'drawer-toggle');
      setDrawer(player, false);
    } else {
      return;
    }
    if (focused) focused.focus({ preventScroll: true }); // the move is not a reason to scroll
  }

  //
  //------- Volume -------//
  //

  // narrator.css says which layout the card is in: the slider beside the
  // speaker (inline) or in a panel the speaker opens (panel).
  function volumeMode(player) {
    return window.getComputedStyle(player.volume).getPropertyValue('--narrator-volume-mode').trim() === 'panel' ? 'panel' : 'inline';
  }

  function volumeLevel(player) {
    return player.audio.muted ? 0 : Math.round(player.audio.volume * 100);
  }

  function updateVolume(player) {
    var level = volumeLevel(player);
    var slider = player.volumeSlider;
    var mute = part(player, 'mute');
    var panel = volumeMode(player) === 'panel';
    var name = level === 0 ? 'sound-off' : level < 50 ? 'sound-low' : 'sound-on';
    slider.value = String(level);
    slider.setAttribute('aria-valuetext', level + '%');
    slider.style.setProperty('--narrator-fill', level + '%');
    if (mute.firstChild.getAttribute('data-icon') !== name) mute.innerHTML = icon(name);
    // Wide, the speaker is a toggle (a fixed name and aria-pressed, which a
    // screen reader announces); narrow, it is a disclosure for the panel.
    if (panel) {
      mute.setAttribute('aria-label', 'Volume, ' + level + '%');
      mute.setAttribute('aria-expanded', String(player.volume.classList.contains('is-open')));
      mute.setAttribute('aria-controls', slider.parentNode.id);
      mute.removeAttribute('aria-pressed');
      slider.setAttribute('aria-orientation', 'vertical');
    } else {
      closeVolumePanel(player);
      mute.setAttribute('aria-label', 'Mute');
      mute.setAttribute('aria-pressed', String(level === 0));
      mute.removeAttribute('aria-expanded');
      mute.removeAttribute('aria-controls');
      slider.removeAttribute('aria-orientation');
    }
  }

  function setVolume(player, level, remember) {
    level = Math.min(100, Math.max(0, Math.round(level)));
    player.audio.volume = level / 100;
    player.audio.muted = false;
    if (level > 0) player.lastVolume = level;
    if (remember) writeSetting('volume', level);
    updateVolume(player);
  }

  // Unmuting from silence brings back the last level heard.
  function toggleMute(player) {
    if (volumeLevel(player) === 0) setVolume(player, player.lastVolume || 100, true);
    else player.audio.muted = true;
    updateVolume(player);
  }

  function closeVolumePanel(player) {
    player.volume.classList.remove('is-open', 'is-below');
    document.removeEventListener('pointerdown', player.listeners.outside, true);
  }

  // Covered when the window edge or a fixed header sits over its top.
  function panelCovered(panel) {
    var rect = panel.getBoundingClientRect();
    var hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + 1);
    return !hit || !panel.contains(hit);
  }

  // The panel rises from the speaker, or drops below it when there is no
  // room above (a sticky card under the window's top or a site header). A
  // press outside closes it: pointerdown, as Safari gives a clicked button
  // or range no focus and a focusout alone would close it mid-drag.
  function setVolumePanel(player, open) {
    closeVolumePanel(player);
    if (open) {
      player.volume.classList.add('is-open');
      if (panelCovered(player.volumeSlider.parentNode)) player.volume.classList.add('is-below');
      document.addEventListener('pointerdown', player.listeners.outside, true);
      player.volumeSlider.focus();
    }
    updateVolume(player);
  }

  //
  //------- Sync engine -------//
  //

  function render(player) {
    var t = player.audio.currentTime;
    var idx = lastAtOrBefore(player.starts, t, function identity(s) { return s; });
    if (idx !== player.activeBlock) {
      if (player.blockEls[player.activeBlock]) player.blockEls[player.activeBlock].classList.remove('is-speaking');
      player.blockEls[idx].classList.add('is-speaking');
      player.activeBlock = idx;
      if (!part(player, 'return').hidden) updatePillArrow(player);
      player.activeWord = -1;
      if (player.following) scrollToActive(player);
    }
    var words = player.record.blocks[idx];
    var wi = words.length ? lastAtOrBefore(words, t, startOf) : -1;
    if (wi !== player.activeWord) {
      player.activeWord = wi;
      paintText(player);
    }
  }

  function tick(player) {
    render(player);
    player.rafId = playing(player) ? window.requestAnimationFrame(function next() { tick(player); }) : null;
  }

  function wordRange(player, blockIndex, wordIndex) {
    var map = player.maps[blockIndex];
    var word = player.record.blocks[blockIndex][wordIndex];
    var start = map.position(word.o);
    var end = map.position(word.o + word.w.length - 1);
    if (!start || !end) return null;
    var range = document.createRange();
    range.setStart(start.node, start.offset);
    range.setEnd(end.node, end.offset + 1);
    return range;
  }

  function paintText(player) {
    if (!player.highlights || player.released) return;
    var registry = window.CSS.highlights;
    registry.delete('narrator-word');
    if (player.settings.word !== 'on' || player.activeBlock < 0 || player.activeWord < 0) return;
    var range = wordRange(player, player.activeBlock, player.activeWord);
    if (range) registry.set('narrator-word', new window.Highlight(range));
  }

  function clearHighlights(player) {
    if (player.highlights) {
      window.CSS.highlights.delete('narrator-word');
    }
  }

  //
  //------- Follow along -------//
  //

  // The readable area is the viewport minus the player card when the card is
  // pinned over it, and minus the site's sticky header (--scroll-offset).
  function readableArea(player) {
    var top = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--scroll-offset')) || 0;
    var bottom = window.innerHeight;
    var card = player.root.querySelector('.narrator-card').getBoundingClientRect();
    if (card.bottom > top && card.top < bottom) {
      if (card.top + card.height / 2 < bottom / 2) top = Math.max(top, card.bottom);
      else bottom = Math.min(bottom, card.top);
    }
    return { top: top, bottom: bottom };
  }

  // The speaking block's top lands a third of the way down the readable area,
  // so the lines after it are in view.
  function scrollToActive(player) {
    var el = player.blockEls[player.activeBlock];
    if (!el) return;
    var area = readableArea(player);
    var anchor = area.top + (area.bottom - area.top) / 3;
    player.programmaticUntil = Date.now() + PROGRAMMATIC_SCROLL_MS;
    window.scrollTo({
      top: window.scrollY + el.getBoundingClientRect().top - anchor,
      behavior: reducedMotion.matches ? 'auto' : 'smooth'
    });
  }

  function blockInView(player) {
    var el = player.blockEls[player.activeBlock];
    if (!el) return true;
    var area = readableArea(player);
    var box = el.getBoundingClientRect();
    return box.bottom > area.top && box.top < area.bottom;
  }

  // The reader moved the page (or focus) away: stop following and offer the
  // way back. Any time after the first play, paused included, so pressing
  // play again never yanks the page. `mine` is a wheel, touch, key or focus
  // move, which is the reader's even inside our own scroll's window.
  function suspendFollowing(player, mine) {
    if (!player.following || !player.article.classList.contains('is-started') || !player.root.classList.contains('is-opened')) return;
    if (!mine && Date.now() < player.programmaticUntil) return;
    player.following = false;
    showPill(player);
  }

  // "Back to the voice" points at the speaking block: up when it has
  // scrolled off the top, down when it is below.
  function showPill(player) {
    updatePillArrow(player);
    part(player, 'return').hidden = false;
  }

  function updatePillArrow(player) {
    var pill = part(player, 'return');
    var block = player.blockEls[player.activeBlock];
    var up = block && block.getBoundingClientRect().bottom < readableArea(player).top;
    var name = up ? 'arrow-up' : 'arrow-down';
    var current = pill.querySelector('.svg-icn');
    if (!current || current.getAttribute('data-icon') !== name) {
      if (current) current.remove();
      pill.insertAdjacentHTML('afterbegin', icon(name));
    }
  }

  // Stop listening: settings close, the audio pauses with its place kept, the
  // marks leave the text, the bar goes and the player is the Listen row in
  // the article again, which offers "Continue listening". Focus goes to its play button without
  // moving the page, so the reader stays where they are.
  function stopListening(player) {
    part(player, 'play').focus({ preventScroll: true });
    player.audio.pause();
    setLoading(player, false);
    setDrawer(player, false);
    player.root.classList.remove('is-opened', 'is-pinned');
    part(player, 'return').hidden = true;
    var t = Math.floor(player.audio.currentTime);
    player.resumeAt = !player.audio.ended && t > RESUME_MARGIN && t < duration(player) - RESUME_MARGIN ? t : null;
    // The page goes back to plain text: no shaded paragraph, no marked word.
    // Play marks them again from the same place.
    if (player.blockEls[player.activeBlock]) player.blockEls[player.activeBlock].classList.remove('is-speaking');
    player.activeBlock = -1;
    player.activeWord = -1;
    clearHighlights(player);
    placeRoot(player);
    measureCard(player);
    updatePlay(player);
  }

  function resumeFollowing(player) {
    player.following = player.settings.follow === 'on';
    hidePill(player);
    if (player.following) scrollToActive(player);
  }

  // Hiding the pill while it has focus would drop focus to the body: hand
  // it to the play button first.
  function hidePill(player) {
    var pill = part(player, 'return');
    if (document.activeElement === pill) part(player, 'play').focus();
    pill.hidden = true;
  }

  function onScrollKey(player, event) {
    if (SCROLL_KEYS.indexOf(event.key) === -1) return;
    var target = event.target;
    if (!target.closest || target.closest(CONTROLS) || player.root.contains(target)) return;
    suspendFollowing(player, true);
  }

  // Focus moved into the article somewhere other than the speaking block
  // (a link, a tab stop): the reader is there now.
  function onArticleFocus(player, event) {
    if (player.root.contains(event.target)) return;
    var speaking = player.blockEls[player.activeBlock];
    if (speaking && speaking.contains(event.target)) return;
    suspendFollowing(player, true);
  }

  //
  //------- Transport -------//
  //

  // Reaching the end is not a pause: `paused` stays false and no pause event
  // fires, so a finished narration must still read as stopped.
  function playing(player) {
    return !player.audio.paused && !player.audio.ended;
  }

  function duration(player) {
    return player.audio.duration || player.record.duration || 0;
  }

  function seek(player, seconds) {
    player.audio.currentTime = Math.min(Math.max(0, seconds), duration(player));
    render(player);
    updateTimes(player, true);
  }

  // The label swaps between Play and Pause, as BD Video's does: no
  // aria-pressed, which would announce "Pause, pressed".
  // Play's states (Figma 69): loading (a spinner, busy), playing (pause),
  // finished (replay), and at rest play. Before the first play it carries
  // the Listen row's words for a screen reader.
  function updatePlay(player) {
    var on = playing(player);
    var ended = player.audio.ended;
    var button = part(player, 'play');
    var opened = player.root.classList.contains('is-opened');
    var name;
    if (player.loading) {
      // The spinner is visual; the name stays the action (Pause while it
      // tries to play), so a focused button does not chatter on every stall.
      button.innerHTML = '<span class="narrator-spinner" aria-hidden="true"></span>';
      name = on ? 'Pause' : 'Play';
    } else {
      // A site's icon set without replay falls back to play.
      button.innerHTML = icon(on ? 'pause-filled' : ended ? 'replay' : 'play-filled') || icon('play-filled');
      name = on ? 'Pause' : ended ? 'Listen again' : 'Play';
    }
    if (player.loading) button.setAttribute('aria-busy', 'true');
    else button.removeAttribute('aria-busy');
    if (!opened && !on && player.record) name = introName(player);
    button.setAttribute('aria-label', name);
    player.article.classList.toggle('is-playing', on);
    updateIntro(player);
  }

  // The Listen row's words: "Listen to this article" with the length,
  // "Continue listening" from a saved place, "Listen again" once finished,
  // "Loading…" while it starts.
  function introWords(player) {
    var total = (player.record && player.record.duration) || 0;
    var at = player.resumeAt;
    if (player.loading) return ['Listen to this article', 'Loading\u2026'];
    if (player.audio.ended) return ['Listen again', formatLength(total)];
    if (at) return ['Continue listening', 'From ' + formatTime(at) + ' of ' + formatTime(total)];
    return ['Listen to this article', formatLength(total)];
  }

  function introName(player) {
    var total = (player.record && player.record.duration) || 0;
    var at = player.resumeAt;
    if (player.audio.ended) return 'Listen again, ' + formatTimeText(total);
    if (at) return 'Continue listening, from ' + formatTimeText(at) + ' of ' + formatTimeText(total);
    return 'Listen to this article, ' + formatTimeText(total);
  }

  function updateIntro(player) {
    if (!player.record) return;
    var words = introWords(player);
    player.root.querySelector('.narrator-intro-title').textContent = words[0];
    part(player, 'length').textContent = words[1];
  }

  // The saved place for this recording, kept while it plays and cleared at the end.
  function placeKey(player) {
    return 'place:' + (player.record && player.record.audio);
  }

  function savePlace(player) {
    var t = Math.floor(player.audio.currentTime);
    var total = duration(player);
    if (!total || t < RESUME_MARGIN || t > total - RESUME_MARGIN) removeSetting(placeKey(player));
    else writeSetting(placeKey(player), t);
  }

  // `announce` writes the scrubber's value and aria-valuetext. A focused
  // range is re-read by a screen reader on every change, so while it has
  // focus and the audio plays only the fill and the visible time move; the
  // value catches up on focus, input, pause and seek.
  function updateTimes(player, announce) {
    var total = duration(player);
    var now = player.scrubbing ? Number(player.scrubber.value) : player.audio.currentTime;
    part(player, 'elapsed').textContent = formatTime(now);
    part(player, 'total').textContent = formatTime(total);
    player.scrubber.style.setProperty('--narrator-fill', (total ? (now / total) * 100 : 0) + '%');
    if (!announce && playing(player) && document.activeElement === player.scrubber) return;
    player.scrubber.max = String(total);
    // The exact time, so the thumb glides with the fill rather than jumping
    // a whole second at a time (a second is 7% of a 15-second clip).
    if (!player.scrubbing) player.scrubber.value = String(player.audio.currentTime);
    player.scrubber.setAttribute('aria-valuetext', formatTimeText(now) + ' of ' + formatTimeText(total));
  }

  //
  //------- Errors -------//
  //

  // One message per failure, written once into the card's status region.
  function showError(player, kind) {
    if (player.released) return;
    var message = MESSAGES[kind];
    var status = part(player, 'status');
    var text = status.querySelector('.narrator-status-text');
    player.root.querySelector('.narrator-card').classList.add('is-error');
    player.message = kind;
    status.classList.remove('visually-hidden');
    status.setAttribute('data-tone', message.tone);
    status.querySelector('.narrator-status-icon').innerHTML = icon(message.icon);
    if (text.textContent !== message.text) text.textContent = message.text;
    setLoading(player, false);
  }

  function clearError(player) {
    var status = part(player, 'status');
    var text = status.querySelector('.narrator-status-text');
    player.message = null;
    if (!text.textContent) return;
    player.root.querySelector('.narrator-card').classList.remove('is-error');
    status.classList.add('visually-hidden');
    status.querySelector('.narrator-status-icon').innerHTML = '';
    text.textContent = '';
  }

  // A load or a mid-play stall: the play button shows a spinner and is busy.
  // A stall that lasts gets the offline message when the device is offline.
  function setLoading(player, on) {
    if (player.loading === on) return;
    player.loading = on;
    window.clearTimeout(player.stallTimer);
    if (on) {
      player.stallTimer = window.setTimeout(function stalled() {
        if (player.loading && navigator.onLine === false) showError(player, 'offlinePlaying');
      }, STALL_MESSAGE_MS);
    }
    updatePlay(player);
  }

  // Offline before anything has played: play waits for the connection.
  function onConnection(player) {
    var offline = navigator.onLine === false;
    var started = player.article.classList.contains('is-started');
    // aria-disabled, not disabled: play stays in the tab order and says why.
    var play = part(player, 'play');
    var waiting = offline && !started;
    if (waiting) {
      play.setAttribute('aria-disabled', 'true');
      play.setAttribute('aria-describedby', part(player, 'status').querySelector('.narrator-status-text').id);
    } else {
      play.removeAttribute('aria-disabled');
      play.removeAttribute('aria-describedby');
    }
    if (waiting) showError(player, 'offline');
    else if (offline && player.loading) showError(player, 'offlinePlaying');
    else if (!offline && (player.message === 'offline' || player.message === 'offlinePlaying')) clearError(player);
  }

  // play() rejects when the browser refuses (autoplay rules, a source it
  // cannot decode). An AbortError only means a pause interrupted it; a
  // media error is reported by the 'error' event instead.
  function startAudio(player) {
    if (part(player, 'play').getAttribute('aria-disabled') === 'true') return;
    // After a network error play() would not fetch again: reload, keep the place.
    if (player.audio.error) {
      var at = player.audio.currentTime;
      player.audio.load();
      if (at) player.audio.currentTime = at;
    }
    // A saved place is picked up on the first play only.
    if (player.resumeAt && player.audio.currentTime === 0) player.audio.currentTime = player.resumeAt;
    player.resumeAt = null;
    if (!playing(player)) setLoading(player, true);
    var started = player.audio.play();
    if (started && typeof started.catch === 'function') {
      started.catch(function playFailed(err) {
        if (err && err.name === 'AbortError') return;
        setLoading(player, false);
        if (player.audio.error) return; // the error event says which
        showError(player, 'play');
      });
    }
  }

  function setMediaSession(player) {
    if (!('mediaSession' in navigator)) return;
    var session = navigator.mediaSession;
    if (typeof window.MediaMetadata === 'function') {
      session.metadata = new window.MediaMetadata({ title: document.title });
    }
    var handlers = {
      play: function playAction() { startAudio(player); },
      pause: function pauseAction() { player.audio.pause(); },
      seekbackward: function backAction() { seek(player, player.audio.currentTime - SKIP_SECONDS); },
      seekforward: function forwardAction() { seek(player, player.audio.currentTime + SKIP_SECONDS); },
      seekto: function seekAction(details) { if (typeof details.seekTime === 'number') seek(player, details.seekTime); }
    };
    Object.keys(handlers).forEach(function bindAction(action) {
      try { session.setActionHandler(action, handlers[action]); } catch (err) { /* Safari throws on actions it lacks */ }
    });
  }

  function clearMediaSession() {
    if (!('mediaSession' in navigator)) return;
    navigator.mediaSession.metadata = null;
    ['play', 'pause', 'seekbackward', 'seekforward', 'seekto'].forEach(function unbindAction(action) {
      try { navigator.mediaSession.setActionHandler(action, null); } catch (err) { /* as above */ }
    });
  }

  //
  //------- Events -------//
  //

  function onPlay(player) {
    player.article.classList.add('is-started');
    // The before-play row opens into the full player, for good on this page:
    // on a phone, straight into the bar.
    // The Listen row's height while it is still the row, for the slot it
    // leaves on a phone (measureCard keeps it current before this).
    if (!player.root.classList.contains('is-opened') && !player.rowHeight) player.rowHeight = player.root.getBoundingClientRect().height;
    player.root.classList.add('is-opened');
    placeRoot(player);
    clearError(player);
    updatePlay(player);
    // Following is suspended and the speaking block is out of sight: offer
    // the way back rather than moving the page.
    if (!player.following && player.settings.follow === 'on' && !blockInView(player)) showPill(player);
    setMediaSession(player);
    if (player.rafId) window.cancelAnimationFrame(player.rafId);
    tick(player);
    updatePin(player);
  }

  // Desktop: the card rests in the article. Once it has scrolled up out of
  // view while playing it pins to the bottom of the screen, at the column's
  // width and place; the root keeps its height so the article holds still.
  // Scrolling back up to its place puts it back. A pause leaves a pinned card
  // pinned, so its play button stays to hand. The phone bar never pins.
  function updatePin(player) {
    if (player.released) return;
    var root = player.root;
    var pinned = root.classList.contains('is-pinned');
    var rect = root.getBoundingClientRect();
    var pin = !barLayout.matches && root.classList.contains('is-opened') && rect.bottom < 0 && (pinned || playing(player));
    if (pin) {
      if (!pinned) root.style.setProperty('--narrator-rest-height', rect.height + 'px');
      root.style.setProperty('--narrator-pin-left', rect.left + 'px');
      root.style.setProperty('--narrator-pin-width', rect.width + 'px');
    }
    if (pin !== pinned) {
      root.classList.toggle('is-pinned', pin);
      measureCard(player);
      if (drawerOpen(player)) placePanel(player);
    }
  }

  // Bound to 'ended' as well: reaching the end fires no pause event.
  function onPause(player) {
    setLoading(player, false);
    if (player.audio.ended) removeSetting(placeKey(player));
    else savePlace(player);
    updatePlay(player);
    updateTimes(player, true);
    if (player.rafId) window.cancelAnimationFrame(player.rafId);
    player.rafId = null;
  }

  function onCardClick(player, event) {
    var button = event.target.closest('[data-narrator-part]');
    if (!button) return;
    var name = button.getAttribute('data-narrator-part');
    if (name === 'play') {
      // play() on a finished element starts it again from the top.
      if (playing(player)) player.audio.pause();
      else startAudio(player);
    } else if (name === 'back') {
      seek(player, player.audio.currentTime - SKIP_SECONDS);
    } else if (name === 'forward') {
      seek(player, player.audio.currentTime + SKIP_SECONDS);
    } else if (name === 'mute') {
      if (volumeMode(player) === 'panel') setVolumePanel(player, !player.volume.classList.contains('is-open'));
      else toggleMute(player);
    } else if (name === 'stop') {
      stopListening(player);
    } else if (name === 'return') {
      resumeFollowing(player); // hidePill hands focus to play
    }
  }

  function onSelect(player, event) {
    var item = event.detail && event.detail.item;
    if (!item) return;
    if (item.closest('[data-narrator-speed]')) setSpeed(player, Number(event.detail.value), true);
  }

  // Click a spoken word (or anywhere in a spoken block) to hear it from there.
  // Only while it plays, so a click made while reading (paused or never
  // started) never starts audio. Never on a link or a control, and never on
  // the first click of a double or triple click or one that selects text:
  // the seek waits CLICK_DELAY_MS and a dblclick or a selection cancels it.
  function onArticleClick(player, event) {
    cancelClick(player);
    if (!playing(player) || event.detail > 1) return;
    if (event.target.closest(INTERACTIVE)) return;
    var block = event.target.closest('[data-narrator-block]');
    var index = player.blockEls.indexOf(block);
    if (index === -1) return;
    var words = player.record.blocks[index];
    var at = caretIndex(player.maps[index], event.clientX, event.clientY);
    var wi = at >= 0 && words.length ? lastAtOrBefore(words, at, offsetOf) : 0;
    var to = words.length ? words[wi].s : player.starts[index];
    if (!isFinite(to)) return; // an empty block after the last spoken one
    player.clickTimer = window.setTimeout(function seekToClick() {
      player.clickTimer = null;
      var selection = window.getSelection && window.getSelection();
      if (selection && !selection.isCollapsed) return;
      if (!playing(player)) return;
      seek(player, to);
      resumeFollowing(player);
    }, CLICK_DELAY_MS);
  }

  function cancelClick(player) {
    if (player.clickTimer) window.clearTimeout(player.clickTimer);
    player.clickTimer = null;
  }

  function caretIndex(map, x, y) {
    if (document.caretPositionFromPoint) {
      var pos = document.caretPositionFromPoint(x, y);
      return pos ? map.indexOf(pos.offsetNode, pos.offset) : -1;
    }
    if (document.caretRangeFromPoint) {
      var range = document.caretRangeFromPoint(x, y);
      return range ? map.indexOf(range.startContainer, range.startOffset) : -1;
    }
    return -1;
  }

  //
  //------- Binding -------//
  //

  function start(player, record) {
    var blocks = record && record.blocks;
    if (!blocks || !Array.isArray(blocks) || typeof record.audio !== 'string') {
      console.error('[narrator] the record at ' + player.src + ' has no audio or blocks');
      return;
    }
    if (blocks.length !== player.blockEls.length) {
      console.error('[narrator] ' + player.src + ' has ' + blocks.length + ' blocks; the article has ' +
        player.blockEls.length + ' [data-narrator-block]. The player stays hidden until the narration is made again.');
      return;
    }
    player.record = record;
    var saved = Number(readSetting(placeKey(player)));
    if (saved > RESUME_MARGIN && saved < (record.duration || 0) - RESUME_MARGIN) player.resumeAt = saved;
    updatePlay(player);
    player.starts = blockStarts(blocks);
    player.maps = player.blockEls.map(function mapOf(el) { return window.bdNarratorText.blockText(el); });

    var audio = player.audio;
    audio.preload = 'metadata';
    audio.src = record.audio;
    var on = player.listeners;
    on.play = function handlePlay() { onPlay(player); };
    on.pause = function handlePause() { onPause(player); };
    on.time = function handleTime() { updateTimes(player); };
    on.meta = function handleMeta() { updateTimes(player, true); };
    on.seeked = function handleSeeked() { render(player); };
    on.error = function handleError() {
      var started = player.article.classList.contains('is-started');
      showError(player, navigator.onLine === false ? (started ? 'offlinePlaying' : 'offline') : 'load');
    };
    on.waiting = function handleWaiting() { if (!player.audio.paused) setLoading(player, true); };
    on.playing = function handlePlaying() {
      setLoading(player, false);
      if (player.message === 'offlinePlaying') clearError(player);
    };
    on.scroll = function handleScroll() {
      suspendFollowing(player, false);
      if (!part(player, 'return').hidden) updatePillArrow(player);
    };
    // Scrolling inside the player (the drawer) is not reading elsewhere.
    on.userScroll = function handleUserScroll(event) {
      if (event && event.target && event.target.nodeType === 1 && player.root.contains(event.target)) return;
      suspendFollowing(player, true);
    };
    on.key = function handleKey(event) { onScrollKey(player, event); };
    on.scrollEnd = function handleScrollEnd() { player.programmaticUntil = 0; };
    on.repaint = function handleResize() { paintText(player); measureCard(player); };
    audio.addEventListener('play', on.play);
    audio.addEventListener('pause', on.pause);
    audio.addEventListener('ended', on.pause);
    audio.addEventListener('timeupdate', on.time);
    audio.addEventListener('loadedmetadata', on.meta);
    audio.addEventListener('seeked', on.seeked);
    audio.addEventListener('error', on.error);
    audio.addEventListener('waiting', on.waiting);
    audio.addEventListener('playing', on.playing);
    window.addEventListener('wheel', on.userScroll, { passive: true });
    window.addEventListener('touchmove', on.userScroll, { passive: true });
    window.addEventListener('scroll', on.scroll, { passive: true });
    on.pin = function handlePin(event) {
      updatePin(player);
      if (event && event.type === 'resize' && drawerOpen(player) && !barLayout.matches) placePanel(player);
    };
    window.addEventListener('scroll', on.pin, { passive: true });
    window.addEventListener('resize', on.pin);
    window.addEventListener('keydown', on.key);
    if ('onscrollend' in window) window.addEventListener('scrollend', on.scrollEnd);
    window.addEventListener('resize', on.repaint);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(on.repaint);

    player.root.classList.add('is-ready');
    onConnection(player);
    measureCard(player);
    updateTimes(player, true);
  }

  // The card's height, for the scroll padding that keeps anchors and focus
  // out from under it (narrator.css).
  function onCardResize(player) {
    if (player.released) return;
    if (drawerOpen(player) && !barLayout.matches) placePanel(player);
    // A switch to the panel would hide a focused inline slider: open it.
    if (volumeMode(player) === 'panel' && document.activeElement === player.volumeSlider) player.volume.classList.add('is-open');
    updateVolume(player);
    if (player.record) measureCard(player);
  }

  // The record plays only on the text it was made from. Where the browser
  // can hash, the fingerprint must match (an edit inside a paragraph would
  // drift the highlights); elsewhere the block count stands in for it.
  function matchesPage(player, record) {
    var blocks = record && record.blocks;
    if (!Array.isArray(blocks)) return Promise.resolve(false);
    if (blocks.length !== player.blockEls.length) {
      console.error('[narrator] ' + player.src + ' has ' + blocks.length + ' blocks; the article has ' + player.blockEls.length + ' [data-narrator-block].');
      return Promise.resolve(false);
    }
    var subtle = window.crypto && window.crypto.subtle;
    if (!record.fingerprint || !subtle || typeof window.TextEncoder !== 'function') return Promise.resolve(true);
    var text = window.bdNarratorText.script(player.article).text;
    return subtle.digest('SHA-256', new window.TextEncoder().encode(text)).then(function compare(hash) {
      var hex = Array.prototype.map.call(new Uint8Array(hash), function byte(b) { return ('0' + b.toString(16)).slice(-2); }).join('');
      if (hex === record.fingerprint) return true;
      // A script on the live page (tabs hiding a panel, an anchor injector)
      // can change the text after the build: readers still get the player
      // when the blocks line up; the author sees the note in local preview.
      if (localPreview()) return false;
      console.warn('[narrator] the text of ' + window.location.pathname + ' differs from its narration; it plays on the matching blocks. Run npx bd-narrate if the article changed.');
      return true;
    }, function noHash() { return true; });
  }

  function localPreview() {
    return /^(localhost|127\.0\.0\.1|\[::1\])$/.test(window.location.hostname);
  }

  // Readers get no player. In local preview the author sees why (Figma 69).
  function outOfDate(player) {
    console.warn('[narrator] the narration at ' + player.src + ' is out of date: the text changed since it was recorded. Run npx bd-narrate, then build again.');
    if (!localPreview()) return;
    var note = document.createElement('div');
    note.className = 'narrator-stale';
    note.setAttribute('role', 'note');
    note.innerHTML = '<p class="narrator-stale-title">Only you can see this, in local preview</p>' +
      '<p>Narration for this page is out of date: the text changed since it was recorded. Run <code>npx bd-narrate</code>, then build again.</p>';
    player.root.parentNode.insertBefore(note, player.root);
    player.staleNote = note;
  }

  function measureCard(player) {
    if (player.released) return;
    // The Listen row at rest: the height of the slot it leaves on a phone.
    if (!player.root.classList.contains('is-opened') && !player.loading) player.rowHeight = player.root.getBoundingClientRect().height;
    document.documentElement.style.setProperty('--narrator-height', player.root.querySelector('.narrator-card').offsetHeight + 'px');
  }

  function bind(root) {
    var article = articleFor(root);
    var src = root.getAttribute('data-narrator-src');
    if (!article || !src) {
      console.error('[narrator] needs data-narrator-src and a [data-narrator-article] to read');
      return;
    }
    if (!window.bdNarratorText) {
      console.error('[narrator] needs narrator-text.js loaded before narrator.js');
      return;
    }
    if (players.length) {
      console.warn('[narrator] one player per page: a second player shares the first one\u2019s word highlights');
    }
    nextId += 1;
    var player = {
      root: root,
      article: article,
      src: src,
      blockEls: window.bdNarratorText.blocksOf(article),
      audio: new Audio(),
      highlights: hasHighlights(),
      settings: {},
      listeners: {},
      record: null,
      starts: [],
      maps: [],
      activeBlock: -1,
      activeWord: -1,
      following: true,
      programmaticUntil: 0,
      scrubbing: false,
      rafId: null,
      clickTimer: null,
      released: false
    };
    players.push(player);

    buildCard(root, 'narrator-' + nextId);
    player.scrubber = root.querySelector('.narrator-scrubber');
    player.volume = part(player, 'volume');
    player.volumeSlider = root.querySelector('.narrator-volume-slider');
    // Without the Custom Highlight API there is no word highlight: the
    // paragraph settings still work.
    if (!player.highlights) root.querySelector('[data-narrator-drawer="word"]').closest('.narrator-drawer-toggle-row').hidden = true;

    // Settings saved before the five switches: carried over once, then dropped.
    var oldHighlight = readSetting('highlight');
    if (oldHighlight) {
      if (oldHighlight !== 'block' && !readSetting('shade')) writeSetting('shade', 'off');
      if (oldHighlight === 'faded' && !readSetting('dim')) writeSetting('dim', 'on');
      removeSetting('highlight');
    }
    var oldText = readSetting('text');
    if (oldText) {
      if (oldText === 'off' && !readSetting('word')) writeSetting('word', 'off');
      removeSetting('text');
    }
    Object.keys(SETTINGS).forEach(function restore(key) {
      var fallback = key === 'follow' ? null : root.getAttribute('data-' + key);
      applySetting(player, key, readSetting(key) || fallback || SETTINGS[key].fallback, false);
    });
    setSpeed(player, Number(readSetting('speed')) || 1, false);
    // Touch has no volume control, so a level set with a mouse never carries
    // over to it (a hybrid laptop would be left quiet with no way up).
    var stored = readSetting('volume');
    var touch = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    setVolume(player, touch || !stored || isNaN(Number(stored)) ? 100 : Number(stored), false);
    player.listeners.volume = function handleVolume() { updateVolume(player); };
    player.listeners.outside = function handleOutside(event) {
      if (!player.volume.contains(event.target)) { closeVolumePanel(player); updateVolume(player); }
    };
    player.audio.addEventListener('volumechange', player.listeners.volume);
    // The card's width decides the volume layout; a sidebar or a parent can
    // change it with no window resize.
    if (window.ResizeObserver) {
      player.cardObserver = new window.ResizeObserver(function handleCardSize() { onCardResize(player); });
      player.cardObserver.observe(root.querySelector('.narrator-card'));
    }
    player.volumeSlider.addEventListener('input', function handleVolumeInput() { setVolume(player, Number(player.volumeSlider.value), false); });
    player.volumeSlider.addEventListener('change', function handleVolumeEnd() { setVolume(player, Number(player.volumeSlider.value), true); });
    // The panel closes on Escape (focus back to the speaker) and once focus
    // leaves it, which a click anywhere else does.
    player.volume.addEventListener('keydown', function handleVolumeKey(event) {
      if (event.key !== 'Escape' || !player.volume.classList.contains('is-open')) return;
      event.preventDefault();
      event.stopPropagation();
      part(player, 'mute').focus(); // first, or the slider's focus keeps it open
      setVolumePanel(player, false);
    });
    // Tabbing away closes it; a press elsewhere is the pointerdown's job.
    player.volume.addEventListener('focusout', function handleVolumeLeave(event) {
      if (event.relatedTarget && !player.volume.contains(event.relatedTarget)) {
        closeVolumePanel(player);
        updateVolume(player);
      }
    });

    root.addEventListener('click', function handleCard(event) { onCardClick(player, event); });
    root.addEventListener('dropdown-select', function handleSelect(event) { onSelect(player, event); });
    root.addEventListener('change', function handleDrawer(event) { onDrawerChange(player, event); });
    part(player, 'drawer-toggle').addEventListener('click', function handleDrawerToggle() { setDrawer(player, !drawerOpen(player)); });
    root.addEventListener('keydown', function handleDrawerKey(event) {
      if (event.key !== 'Escape' || !drawerOpen(player) || event.defaultPrevented) return;
      if (!event.target.closest || !event.target.closest('.narrator-drawer, .narrator-drawer-toggle')) return;
      event.preventDefault();
      event.stopPropagation();
      part(player, 'drawer-toggle').focus(); // first, so the close keeps focus here
      setDrawer(player, false);
    });
    // Focus leaving the player closes the drawer, or it could cover what has
    // focus; a tap on plain text (no new focus) leaves it open.
    root.addEventListener('focusout', function handleDrawerLeave(event) {
      var to = event.relatedTarget;
      if (!drawerOpen(player) || !to) return;
      var toggle = part(player, 'drawer-toggle');
      var panel = document.getElementById(toggle.getAttribute('aria-controls'));
      // Desktop: the panel covers the card's controls, so focus leaving the
      // panel and its button closes it. Phone: only leaving the player.
      var away = barLayout.matches ? !root.contains(to) : !panel.contains(to) && to !== toggle;
      if (away) setDrawer(player, false);
    });
    player.listeners.panelOutside = function handlePanelOutside(event) {
      var toggle = part(player, 'drawer-toggle');
      if (!document.getElementById(toggle.getAttribute('aria-controls')).contains(event.target) && !toggle.contains(event.target)) setDrawer(player, false);
    };
    // Closing or hiding the tab keeps the place, for "Continue listening".
    player.listeners.leave = function handleLeave(event) {
      if (event.type === 'visibilitychange' && document.visibilityState !== 'hidden') return;
      if (player.record && player.article.classList.contains('is-started') && !player.audio.ended) savePlace(player);
    };
    window.addEventListener('pagehide', player.listeners.leave);
    document.addEventListener('visibilitychange', player.listeners.leave);
    player.listeners.connection = function handleConnection() { onConnection(player); };
    window.addEventListener('online', player.listeners.connection);
    window.addEventListener('offline', player.listeners.connection);
    bindDrawerSwipe(player);
    placeRoot(player);
    // A rotation can change the drawer's mode (docked or anchored).
    player.listeners.layout = function handleLayout() {
      placeRoot(player);
      if (drawerOpen(player)) setDrawer(player, true);
    };
    if (barLayout.addEventListener) barLayout.addEventListener('change', player.listeners.layout);
    player.scrubber.addEventListener('input', function handleScrub() {
      player.scrubbing = true;
      updateTimes(player, true);
    });
    // Whole seconds for the arrow keys while it has focus; free otherwise.
    player.scrubber.addEventListener('focus', function handleScrubFocus() {
      player.scrubber.step = '1';
      updateTimes(player, true);
    });
    player.scrubber.addEventListener('blur', function handleScrubBlur() { player.scrubber.step = 'any'; });
    player.scrubber.addEventListener('change', function handleScrubEnd() {
      player.scrubbing = false;
      seek(player, Number(player.scrubber.value));
    });
    article.addEventListener('click', function handleArticle(event) { onArticleClick(player, event); });
    article.addEventListener('dblclick', function handleDouble() { cancelClick(player); });
    article.addEventListener('focusin', function handleFocus(event) { onArticleFocus(player, event); });

    fetch(src)
      .then(function readRecord(response) {
        if (!response.ok) throw new Error('HTTP ' + response.status);
        return response.json();
      })
      .then(function useRecord(record) {
        if (player.released) return null;
        return matchesPage(player, record).then(function useMatch(ok) {
          if (player.released) return;
          if (ok) start(player, record);
          else outOfDate(player);
        });
      })
      .catch(function noRecord(err) {
        console.warn('[narrator] no narration at ' + src + ' (' + err.message + '); the player stays hidden');
      });
  }

  //
  //------- Teardown -------//
  //

  // Audio never plays on across a page change. Only listeners, the frame and
  // the highlights go; the leaving page keeps its look for the leave animation.
  function release(player) {
    player.released = true;
    if (player.rafId) window.cancelAnimationFrame(player.rafId);
    player.rafId = null;
    cancelClick(player);
    player.audio.pause();
    clearHighlights(player);
    var on = player.listeners;
    if (player.cardObserver) player.cardObserver.disconnect();
    closeVolumePanel(player);
    window.clearTimeout(player.stallTimer);
    window.removeEventListener('online', on.connection);
    window.removeEventListener('offline', on.connection);
    window.removeEventListener('pagehide', on.leave);
    document.removeEventListener('visibilitychange', on.leave);
    if (player.record && player.article.classList.contains('is-started') && !player.audio.ended) savePlace(player);
    document.removeEventListener('pointerdown', on.panelOutside, true);
    player.audio.removeEventListener('volumechange', on.volume);
    if (on.scroll) {
      ['play', 'pause', 'ended'].forEach(function off(type) { player.audio.removeEventListener(type, type === 'play' ? on.play : on.pause); });
      player.audio.removeEventListener('timeupdate', on.time);
      player.audio.removeEventListener('loadedmetadata', on.meta);
      player.audio.removeEventListener('seeked', on.seeked);
      player.audio.removeEventListener('error', on.error);
      player.audio.removeEventListener('waiting', on.waiting);
      player.audio.removeEventListener('playing', on.playing);
      window.removeEventListener('wheel', on.userScroll);
      window.removeEventListener('touchmove', on.userScroll);
      window.removeEventListener('scroll', on.scroll);
      window.removeEventListener('scroll', on.pin);
      window.removeEventListener('resize', on.pin);
      window.removeEventListener('keydown', on.key);
      window.removeEventListener('scrollend', on.scrollEnd);
      window.removeEventListener('resize', on.repaint);
      document.documentElement.style.removeProperty('--narrator-height');
    }
    // Drop the source so the browser stops buffering a page that is leaving.
    player.audio.removeAttribute('src');
    player.audio.load();
    if (barLayout.removeEventListener) barLayout.removeEventListener('change', on.layout);
    // Back into the page it came from, so it leaves with that page.
    if (player.placeholder) {
      if (player.placeholder.parentNode) player.placeholder.parentNode.replaceChild(player.root, player.placeholder);
      else player.root.remove();
      player.placeholder = null;
    }
    if (player.staleNote) player.staleNote.remove();
    delete player.root.dataset.narratorBound;
  }

  function releasePlayers() {
    if (players.length) clearMediaSession();
    players.forEach(release);
    players = [];
  }

  //
  //------- Initialize -------//
  //

  function initNarrator(root) {
    var bound = 0;
    Array.prototype.forEach.call(subjectsIn(root), function bindOne(el) {
      if (el.dataset.narratorBound) return;
      el.dataset.narratorBound = 'true';
      bind(el);
      bound += 1;
    });
    if (bound) console.log('[narrator] v' + VERSION + ': ' + bound + ' bound');
  }

  window.initNarrator = initNarrator;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function initOnReady() {
      initNarrator();
    });
  } else {
    initNarrator();
  }

  document.addEventListener('bd:after-nav', function initAfterNav(event) {
    initNarrator(event.detail && event.detail.container);
  });

  document.addEventListener('bd:before-nav', releasePlayers);
})();
