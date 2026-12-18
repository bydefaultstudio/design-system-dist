/* @bydefaultstudio/design-system v9.2.0 */
/**
 * Component Purpose: Missing image — a placeholder in place of a design-system
 * image whose file fails to load.
 * Author: By Default
 * Created: 2026-12-10
 * Version: 1.0.0
 *
 * A broken <img> can't be styled reliably (Safari draws no pseudo-elements
 * on it), so this script swaps it: the image is hidden and a .img-missing box
 * takes its place. The box gets the image's layout classes and data-width,
 * -ratio, -float, -frame and -align, so it keeps the width, ratio, float and
 * frame the picture would have had. What
 * it shows steps with its own width, in CSS (design-system.css §24).
 *
 * What counts as missing:
 *   - an `error` event from the image (404, an expired link, a blocked host,
 *     a file the browser can't decode, src="", the network dropping);
 *   - an image that failed before this script loaded, found by checking every
 *     image once on load and after each page swap;
 *   - an image with no src at all, which requests nothing and never fails.
 * Never missing: an image still loading, or a lazy one not yet in view.
 *
 * What it says: the image's name first (its alt, or aria-labelledby,
 * aria-label, title), because it is what was meant to be there; "Image
 * missing" covers an image without one. A screen reader hears the name once,
 * from the box. A decorative image (alt="", aria-hidden, a presentation
 * role) stays silent, as it was.
 *
 * If the image loads after all (its src changed, the network came back), the
 * box is removed and the image shown again.
 *
 * Scope: design-system images only (.img, card and gallery media). Logos,
 * avatars and anything third-party keep their own behaviour.
 *
 * Limits: an image removed from the page after it failed leaves its box
 * behind; a page that re-renders images itself removes both, or calls
 * window.initMissingImage(el) on what it builds.
 *
 * Design: Website file, page "Missing image", R02, signed off 2026-12-10.
 *
 * Layer: core. Ships in the package (component-modules.json) and the docs
 * kit's default scripts.
 */

(function () {
  'use strict';

  var VERSION = '1.0.0';

  // A selector string, not a dependency: .gallery-media is the docs-site
  // Gallery's tile, and matches nothing in a product without it.
  var SELECTOR = 'img.img, img.card-image, img.gallery-media';
  var LABEL = 'Image missing';
  var ICON_NAME = 'photo-x';

  // The photo-x icon, drawn here as the fallback for a site whose icon set
  // lacks it (assets/images/svg-icons/photo-x.svg).
  var ICON = '<svg viewBox="0 0 24 24" fill="none" width="100%" height="100%" aria-hidden="true"><path d="M24 15.4141L21.4141 18L24 20.5859L22.5859 22L20 19.4141L17.4141 22L16 20.5859L18.5859 18L16 15.4141L17.4141 14L20 16.5859L22.5859 14L24 15.4141Z" fill="currentColor"/><path d="M21 12.5H19V7C19 5.89543 18.1046 5 17 5H6C4.89543 5 4 5.89543 4 7V11L8 8L14.5 13.3154L14.8242 13.5889L13.4072 15.0059L7.94629 10.5391L4 13.499V15C4 16.1046 4.89543 17 6 17H14.5V19H2V3H21V12.5Z" fill="currentColor"/><path d="M15 7C16.1046 7 17 7.89543 17 9C17 10.1046 16.1046 11 15 11C13.8954 11 13 10.1046 13 9C13 7.89543 13.8954 7 15 7Z" fill="currentColor"/></svg>';

  // The layout the box takes from the image, and nothing else: a behaviour
  // hook copied onto a <div> (bd-animate's data-bd-*, a lazy-loader's
  // data-src, a lightbox) would act on the box or leave it hidden.
  var LAYOUT_CLASSES = ['img', 'card-image', 'gallery-media'];
  var LAYOUT_ATTRS = ['data-width', 'data-ratio', 'data-float', 'data-frame', 'data-align'];

  // Each failed image's box, so restore() removes that box wherever it ended
  // up, not whatever happens to sit next to the image.
  var boxes = new WeakMap();

  //
  //------- Utilities -------//
  //

  // The site's own drawing of the icon (window.bdIcons, handed over by
  // nav.js), else the one above. Read when a box is built, so script order
  // doesn't matter.
  function iconHtml() {
    var icons = window.bdIcons;
    return '<span class="svg-icn" data-icon="' + ICON_NAME + '" aria-hidden="true">' +
      ((icons && icons[ICON_NAME]) || ICON) + '</span>';
  }

  function inScope(node) {
    return node && node.tagName === 'IMG' && node.matches(SELECTOR);
  }

  // The element the box goes after: the image, or its <picture>, which may
  // only hold sources and an image.
  function anchorOf(img) {
    var parent = img.parentElement;
    return parent && parent.tagName === 'PICTURE' ? parent : img;
  }

  function positiveNumber(value) {
    var n = parseFloat(value);
    return n > 0 ? n : 0;
  }

  // Hidden from assistive tech by its author: alt="" (or only spaces) with
  // no aria-label or aria-labelledby to name it anyway, aria-hidden, or a
  // presentation role. Its box stays silent too.
  function isDecorative(img) {
    var alt = img.getAttribute('alt');
    var role = (img.getAttribute('role') || '').trim();
    var named = img.hasAttribute('aria-label') || img.hasAttribute('aria-labelledby');
    return (alt !== null && alt.trim() === '' && !named) ||
      img.getAttribute('aria-hidden') === 'true' ||
      role === 'presentation' || role === 'none';
  }

  // The image's name, from the same sources a browser uses: aria-labelledby,
  // aria-label, alt, title. Empty when it has none.
  function nameOf(img) {
    var ids = (img.getAttribute('aria-labelledby') || '').trim();
    if (ids) {
      var text = ids.split(/\s+/).map(function labelText(id) {
        var el = document.getElementById(id);
        return el ? el.textContent.trim() : '';
      }).filter(Boolean).join(' ');
      if (text) return text;
    }
    var candidates = [img.getAttribute('aria-label'), img.getAttribute('alt'), img.getAttribute('title')];
    for (var i = 0; i < candidates.length; i++) {
      if (candidates[i] && candidates[i].trim()) return candidates[i].trim();
    }
    return '';
  }

  //
  //------- Main Functions -------//
  //

  function buildBox(img) {
    var box = document.createElement('div');
    var name = nameOf(img);

    box.className = LAYOUT_CLASSES.filter(function has(c) {
      return img.classList.contains(c);
    }).concat('img-missing').join(' ');
    LAYOUT_ATTRS.forEach(function copyAttr(attr) {
      if (img.hasAttribute(attr)) box.setAttribute(attr, img.getAttribute(attr));
    });

    // The ratio from the width and height attributes. data-ratio, when there
    // is one, wins in CSS, because it crops the picture to that shape.
    var w = positiveNumber(img.getAttribute('width'));
    var h = positiveNumber(img.getAttribute('height'));
    if (w && h) box.style.setProperty('--img-missing-ratio', w + ' / ' + h);

    var html = iconHtml();
    if (name) {
      var altText = document.createElement('p');
      altText.className = 'img-missing-alt';
      altText.textContent = name;
      html += altText.outerHTML;
    }
    html += '<p class="img-missing-label">' + LABEL + '</p>';
    box.innerHTML = html;

    if (isDecorative(img)) {
      // Silent before, silent now.
      box.setAttribute('aria-hidden', 'true');
    } else {
      // The box stands in for the image: one name, read once. Its children
      // are presentational under role="img".
      box.setAttribute('role', 'img');
      box.setAttribute('aria-label', name || LABEL);
    }
    return box;
  }

  function showMissing(img) {
    if (img.hasAttribute('data-missing-image')) return;
    var box = buildBox(img);
    img.setAttribute('data-missing-image', '');
    anchorOf(img).insertAdjacentElement('afterend', box);
    boxes.set(img, box);
  }

  // The image loaded after all: its box goes, the image comes back.
  function restore(img) {
    if (!img.hasAttribute('data-missing-image')) return;
    var box = boxes.get(img);
    if (box) box.remove();
    boxes.delete(img);
    img.removeAttribute('data-missing-image');
  }

  // Waiting for something to give it a source: a <picture> source, or a
  // lazy-loading script that copies data-src across later. If that source
  // fails, its error event arrives here like any other.
  function awaitsSource(img) {
    var parent = img.parentElement;
    if (parent && parent.tagName === 'PICTURE' && parent.querySelector('source[srcset]')) return true;
    return img.hasAttribute('data-src') || img.hasAttribute('data-srcset');
  }

  // An image that failed before the error listener was there. Loaded with
  // pixels, or still loading (a lazy one not yet in view), is never missing.
  // complete with none is a failure, an image with no source at all, or an
  // SVG with no size of its own; decode() tells them apart, rejecting only
  // for an image with nothing to show.
  function check(img) {
    if (img.hasAttribute('data-missing-image')) return;
    if (img.naturalWidth > 0 || !img.complete) return;
    // No source tried at all (currentSrc is what the browser picked, from
    // src, srcset or a <picture> source). A <picture> source that was tried
    // and failed has a currentSrc, and goes on to decode() below.
    var src = img.getAttribute('src');
    if (!img.currentSrc && !img.srcset && (src === null || src.trim() === '')) {
      if (!awaitsSource(img)) showMissing(img);
      return;
    }
    if (typeof img.decode !== 'function') {
      showMissing(img);
      return;
    }
    img.decode().catch(function decodeFailed() {
      // Still broken, and not swapped meanwhile by a late load or error.
      if (img.isConnected && img.naturalWidth === 0) showMissing(img);
    });
  }

  // Checks an element, or every image inside it. Public, for a page that
  // builds images after load outside the page swap (a carousel, a filter):
  // an image that failed before it reached the document fired its error
  // where no listener could hear it.
  function initMissingImage(scopeOrEl) {
    var root = scopeOrEl || document;
    if (inScope(root)) {
      check(root);
      return;
    }
    Array.prototype.forEach.call(root.querySelectorAll(SELECTOR), check);
  }

  //
  //------- Event Listeners -------//
  //

  // error and load don't bubble, so one listener on document in the capture
  // phase hears every image, including ones added later.
  function handleError(event) {
    if (inScope(event.target)) showMissing(event.target);
  }

  function handleLoad(event) {
    if (inScope(event.target) && event.target.naturalWidth > 0) restore(event.target);
  }

  //
  //------- Initialize -------//
  //

  if (window.__missingImageInit) return;
  window.__missingImageInit = true;
  window.initMissingImage = initMissingImage;

  document.addEventListener('error', handleError, true);
  document.addEventListener('load', handleLoad, true);

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function onReady() {
      initMissingImage();
    });
  } else {
    initMissingImage();
  }

  document.addEventListener('bd:after-nav', function onAfterNav(event) {
    initMissingImage(event.detail && event.detail.container);
  });

  console.log('[missing-image] v' + VERSION + ' — init');
})();
