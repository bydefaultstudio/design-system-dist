/* @bydefaultstudio/design-system v9.4.0 */
/**
 * Component Purpose: Gallery — a card of images that opens a full-screen lightbox.
 * Author: By Default
 * Created: 2026-09-18
 * Version: 2.2.0
 *
 * A gallery of images becomes a preview card: a header with the count and an
 * Open gallery button, square tiles that crop each image from the centre
 * (gallery.css), and past four images a "+N more" tile over the fourth.
 * Every tile opens a full-screen Dialog holding a bd-carousel of every image,
 * shown whole, which swipes by touch and drags with a mouse.
 *
 * 2.2.0: ships in the package with gallery.css (moved from the docs-site
 * stylesheet), so any site can load it; no change in behaviour.
 *
 * 2.1.0: one or two images of one ratio show whole, uncropped (CSS shows
 * them so before this script runs); this script adds data-gallery-crop, back
 * to square tiles, when two images differ or an image has no width and height.
 *
 * 2.0.0 replaced the grid of images and videos (data-cols, data-ratio, one
 * video at a time, lazy video metadata): it was never used outside its own
 * demos. Video in the lightbox is on the roadmap.
 *
 * Usage:
 *   <div class="gallery" data-gallery="Applied work">
 *     <figure class="gallery-item">
 *       <img class="gallery-media" src="..." width="1080" height="1350" alt="...">
 *       <figcaption class="gallery-caption">What this shows.</figcaption>
 *     </figure>
 *   </div>
 *
 * The value of data-gallery names the card; without one it reads Gallery.
 *
 * Layer: core. Load it with gallery.css, dialog.js, bd-carousel.js and
 * bd-carousel.css (spec/gallery.md).
 */

(function () {
  'use strict';

  var VERSION = '2.3.0';
  var SELECTOR = '[data-gallery]';

  // The preview shows four tiles; past that the fourth becomes "+N more",
  // where N counts it and every image after it (8 images show +5).
  var PREVIEW_TILES = 4;

  // Brand icons (assets/images/svg-icons), drawn here because the lightbox
  // is built by script. A site's own icon set wins when it supplies one.
  var ICONS = {
    'chevron-left': '<svg width="100%" height="100%" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M7.6 12L13.6 6L15 7.4L11.8142 10.5858C11.0332 11.3668 11.0332 12.6332 11.8142 13.4142L15 16.6L13.6 18L7.6 12Z" fill="currentColor"/></svg>',
    'chevron-right': '<svg width="100%" height="100%" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M16.4 12L10.4 18L9 16.6L12.1858 13.4142C12.9668 12.6332 12.9668 11.3668 12.1858 10.5858L9 7.4L10.4 6L16.4 12Z" fill="currentColor"/></svg>',
    'close': '<svg width="100%" height="100%" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M7.4 18L6 16.6L9.18579 13.4142C9.96684 12.6332 9.96684 11.3668 9.18579 10.5858L6 7.4L7.4 6L10.5858 9.18579C11.3668 9.96684 12.6332 9.96684 13.4142 9.18579L16.6 6L18 7.4L14.8142 10.5858C14.0332 11.3668 14.0332 12.6332 14.8142 13.4142L18 16.6L16.6 18L13.4142 14.8142C12.6332 14.0332 11.3668 14.0332 10.5858 14.8142L7.4 18Z" fill="currentColor"/></svg>',
    'open-full': '<svg width="100%" height="100%" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M3 21V13H5V15.1858C5 16.0767 6.07714 16.5229 6.70711 15.8929L15.8929 6.70711C16.5229 6.07714 16.0767 5 15.1858 5H13V3H21V11H19V8.81421C19 7.92331 17.9229 7.47714 17.2929 8.10711L8.10711 17.2929C7.47714 17.9229 7.92331 19 8.81421 19H11V21H3Z" fill="currentColor"/></svg>'
  };

  // Lightboxes built for galleries on this page, released on bd:before-nav.
  var lightboxes = [];

  //
  //------- Utilities -------//
  //

  // An element handed in IS the subject when it matches; otherwise search its
  // descendants. The `root.matches &&` guard is not defensive padding —
  // `document` has no matches(), and no-argument init resolves to document.
  function subjectsIn(root) {
    var scope = root || document;
    return scope.matches && scope.matches(SELECTOR)
      ? [scope]
      : scope.querySelectorAll(SELECTOR);
  }

  //
  //------- Lightbox: preview card -------//
  //

  function icon(name) {
    var own = window.bdIcons && window.bdIcons[name];
    return '<span class="svg-icn" data-icon="' + name + '" aria-hidden="true">' + (own || ICONS[name]) + '</span>';
  }

  function itemsOf(gallery) {
    return Array.prototype.filter.call(gallery.children, function isItem(el) {
      // An item with no picture has no slide, so it would throw the count off.
      return el.classList.contains('gallery-item') && !!el.querySelector('.gallery-media');
    });
  }

  function titleOf(gallery) {
    return gallery.dataset.gallery || 'Gallery';
  }

  // True when every image carries width and height and they share one ratio,
  // to within 1% (a 1080 x 1350 and an 800 x 1000 are both 4:5).
  function sameRatio(items) {
    var first = null;
    return items.every(function matches(item) {
      var media = item.querySelector('.gallery-media');
      var w = media && Number(media.getAttribute('width'));
      var h = media && Number(media.getAttribute('height'));
      if (!w || !h) return false;
      if (first === null) first = w / h;
      return Math.abs(w / h - first) / first < 0.01;
    });
  }

  function plural(n) {
    return n + (n === 1 ? ' image' : ' images');
  }

  // Turns a gallery of images into the preview card: a header with the count
  // and an Open gallery button, every tile a button, and past four tiles a
  // "+N more" tile over the fourth. Idempotent: a gallery already enhanced
  // (a re-bind after an aborted transition) keeps its header and buttons.
  function enhancePreview(gallery) {
    var items = itemsOf(gallery);
    var total = items.length;
    if (!total || gallery.querySelector(':scope > .gallery-header')) return;

    var header = document.createElement('div');
    header.className = 'gallery-header';
    header.innerHTML =
      '<p class="gallery-title"><span class="gallery-name"></span> <span class="gallery-total"></span></p>' +
      '<button type="button" class="button gallery-open-all" data-variant="text" data-size="small" data-gallery-index="0">' +
      icon('open-full') + '<span>Open gallery</span></button>';
    header.querySelector('.gallery-name').textContent = titleOf(gallery);
    header.querySelector('.gallery-total').textContent = '· ' + plural(total);
    gallery.insertBefore(header, gallery.firstChild);
    // One or two images show whole only when they line up: same ratio, known.
    if (total <= 2 && !sameRatio(items)) gallery.setAttribute('data-gallery-crop', '');
    // bd-cursor's label beside the zoom pointer. data-gallery-cursor-label
    // on the gallery renames it; an empty value turns it off.
    var cursorLabel = gallery.hasAttribute('data-gallery-cursor-label')
      ? gallery.getAttribute('data-gallery-cursor-label')
      : 'Open image';

    items.forEach(function makeTile(item, i) {
      var media = item.querySelector('.gallery-media');
      if (!media) return;
      if (total > PREVIEW_TILES && i >= PREVIEW_TILES) {
        item.hidden = true;
        return;
      }
      var tile = document.createElement('button');
      tile.type = 'button';
      tile.className = 'gallery-open';
      tile.dataset.galleryIndex = String(i);
      // The caption is hidden on the card, so the tile's name carries it.
      var caption = item.querySelector('.gallery-caption');
      var words = media.getAttribute('alt') || (caption && caption.textContent.trim()) || '';
      tile.setAttribute('aria-label', 'Open image ' + (i + 1) + ' of ' + total + (words ? ': ' + words : ''));
      if (cursorLabel) tile.setAttribute('data-cursor-label', cursorLabel);
      media.parentNode.insertBefore(tile, media);
      tile.appendChild(media);

      if (total > PREVIEW_TILES && i === PREVIEW_TILES - 1) {
        var more = total - (PREVIEW_TILES - 1);
        tile.classList.add('is-more');
        tile.setAttribute('aria-label', 'Open gallery, ' + more + ' more ' + (more === 1 ? 'image' : 'images'));
        if (cursorLabel) tile.setAttribute('data-cursor-label', 'Open gallery');
        var badge = document.createElement('span');
        badge.className = 'gallery-more';
        badge.setAttribute('aria-hidden', 'true');
        badge.innerHTML = '<span class="gallery-more-count"></span><span>more</span>';
        badge.firstChild.textContent = '+' + more;
        tile.appendChild(badge);
      }
    });
  }

  //
  //------- Lightbox: dialog -------//
  //

  // Built on first open, from the gallery's own images, so an author writes
  // each image once. It goes on <body>: a dialog lives outside the page
  // container a transition swaps (spec/dialog.md).
  function buildLightbox(gallery) {
    var items = itemsOf(gallery);
    var title = titleOf(gallery);
    var dialog = document.createElement('dialog');
    dialog.className = 'dialog gallery-lightbox';
    dialog.setAttribute('data-theme', 'dark');
    dialog.setAttribute('aria-label', title);
    dialog.innerHTML =
      '<div class="gallery-lightbox-inner bd-carousel" data-bd-carousel data-bd-carousel-drag data-bd-carousel-noun="Image" role="region" aria-roledescription="carousel">' +
        '<div class="gallery-lightbox-bar">' +
          '<span class="bd-carousel-count" data-bd-carousel-count></span>' +
          '<button type="button" class="button close-btn" data-icon-only data-size="small" data-dialog-close aria-label="Close">' + icon('close') + '</button>' +
        '</div>' +
        '<div class="gallery-lightbox-stage">' +
          '<button type="button" class="button gallery-lightbox-prev" data-variant="outline" data-icon-only data-size="small" data-bd-carousel-prev aria-label="Previous image">' + icon('chevron-left') + '</button>' +
          '<div class="bd-carousel-track" data-bd-carousel-track></div>' +
          '<button type="button" class="button gallery-lightbox-next" data-variant="outline" data-icon-only data-size="small" data-bd-carousel-next aria-label="Next image">' + icon('chevron-right') + '</button>' +
        '</div>' +
      '</div>';
    // The dialog carries the title; the region inside it says what it holds.
    dialog.firstChild.setAttribute('aria-label', 'Images');

    var track = dialog.querySelector('[data-bd-carousel-track]');
    items.forEach(function addSlide(item, i) {
      var media = item.querySelector('.gallery-media');
      if (!media) return;
      var slide = document.createElement('figure');
      slide.className = 'gallery-lightbox-slide';
      slide.setAttribute('role', 'group');
      slide.setAttribute('aria-roledescription', 'slide');
      slide.setAttribute('aria-label', (i + 1) + ' of ' + items.length);
      var img = document.createElement('img');
      img.className = 'gallery-lightbox-media';
      ['src', 'srcset', 'sizes', 'alt', 'width', 'height'].forEach(function copy(attr) {
        if (media.hasAttribute(attr)) img.setAttribute(attr, media.getAttribute(attr));
      });
      img.loading = 'lazy';
      slide.appendChild(img);
      var caption = item.querySelector('.gallery-caption');
      if (caption) {
        var cap = document.createElement('figcaption');
        cap.className = 'gallery-lightbox-caption';
        cap.textContent = caption.textContent;
        slide.appendChild(cap);
      }
      track.appendChild(slide);
    });

    document.body.appendChild(dialog);
    if (window.initBdCarousel) window.initBdCarousel(dialog.firstChild);
    else console.warn('[gallery] the lightbox needs bd-carousel.js loaded; its buttons and count do nothing without it');
    lightboxes.push({ gallery: gallery, dialog: dialog });
    return dialog;
  }

  function lightboxFor(gallery) {
    for (var i = 0; i < lightboxes.length; i += 1) {
      if (lightboxes[i].gallery === gallery) return lightboxes[i].dialog;
    }
    return buildLightbox(gallery);
  }

  // Focus goes back to the tile that opened the lightbox. Current browsers
  // do this for a modal dialog; older WebKit does not, so it is said here.
  function returnFocus(event) {
    var opener = event.currentTarget.bdOpener;
    event.currentTarget.bdOpener = null;
    if (opener && opener.isConnected && document.activeElement !== opener) opener.focus();
  }

  function openLightbox(gallery, index) {
    var dialog = lightboxFor(gallery);
    dialog.bdOpener = document.activeElement;
    if (!dialog.bdReturnBound) {
      dialog.bdReturnBound = true;
      dialog.addEventListener('close', returnFocus);
    }
    if (window.bdOpenSurface) window.bdOpenSurface(dialog);
    else if (!dialog.open) dialog.showModal();
    // The track has no size until the dialog is shown; move on the next frame.
    window.requestAnimationFrame(function landOnSlide() {
      if (window.bdCarouselGoTo) window.bdCarouselGoTo(dialog.firstChild, index, { instant: true });
    });
  }

  function handleOpen(event) {
    var trigger = event.target.closest('.gallery-open, .gallery-open-all');
    if (!trigger || !event.currentTarget.contains(trigger)) return;
    openLightbox(event.currentTarget, Number(trigger.dataset.galleryIndex) || 0);
  }

  //
  //------- Teardown -------//
  //

  // For pages left via a client-side navigation. The bind flag is cleared on
  // the leaving galleries, so a gallery that survives (an aborted transition)
  // re-binds on the next arrival; re-adding the same listener is a no-op.
  function resetGalleries(event) {
    var leaving = (event && event.detail && event.detail.container) || document;
    // A lightbox belongs to the page that built it; the next page builds its own.
    // An open lightbox (or one still playing its exit) is closed and removed
    // once its close event has landed, so dialog.js's document listener sees
    // it and clears its own state; a closed one goes at once.
    lightboxes.forEach(function release(entry) {
      var dialog = entry.dialog;
      if (dialog.open) {
        dialog.addEventListener('close', function removeAfterClose() {
          dialog.remove();
        }, { once: true });
        dialog.close();
      } else {
        dialog.remove();
      }
    });
    lightboxes = [];
    Array.prototype.forEach.call(subjectsIn(leaving), function unbind(gallery) {
      delete gallery.dataset.galleryBound;
    });
  }

  //
  //------- Initialize -------//
  //

  function initGallery(root) {
    var bound = 0;
    Array.prototype.forEach.call(subjectsIn(root), function bind(gallery) {
      if (gallery.dataset.galleryBound) return;
      gallery.dataset.galleryBound = 'true';
      enhancePreview(gallery);
      gallery.addEventListener('click', handleOpen);
      bound += 1;
    });
    if (bound) console.log('[gallery] v' + VERSION + ' — ' + bound + ' bound');
  }

  // On a hard load only the first of these runs: bd:after-nav comes from
  // the router's after hook, which is not part of the once lifecycle. The dataset
  // guard covers the other overlap — a document-wide call and a
  // container-scoped one landing on the same root.
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function initOnReady() {
      initGallery();
    });
  } else {
    initGallery();
  }

  document.addEventListener('bd:after-nav', function initAfterNav(event) {
    initGallery(event.detail && event.detail.container);
  });

  document.addEventListener('bd:before-nav', resetGalleries);
})();
