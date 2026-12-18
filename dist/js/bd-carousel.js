/* @bydefaultstudio/design-system v9.2.0 */
/**
 * Component Purpose: BD Carousel — a row of slides that swipes, with previous
 * and next buttons, a live count, and keyboard control.
 * Author: By Default
 * Created: 2026-12-10
 * Version: 1.1.0
 *
 * The track is CSS (bd-carousel.css): a scroll-snap row, so it swipes by
 * touch and trackpad with no script at all. This file adds what CSS cannot:
 *
 *   1. Previous and next buttons, marked aria-disabled at either end.
 *   2. A count ("4 / 8") kept in step with the row however it moved, spoken
 *      once it settles ("Slide 4 of 8"; data-bd-carousel-noun names the
 *      thing, so a gallery says "Image 4 of 8").
 *   3. Arrow keys, Home and End while focus is anywhere inside the carousel.
 *   4. A slide that takes focus scrolls fully into view, which the browser
 *      does not do for an element already partly visible.
 *   5. With data-bd-carousel-drag, a mouse drags the row (1.1.0).
 *
 * Markup (every hook is a data attribute; the count and buttons may sit
 * anywhere inside the root, so a page can place them where its design says):
 *
 *   <div class="bd-carousel" data-bd-carousel role="region"
 *        aria-roledescription="carousel" aria-label="Applied work">
 *     <div class="bd-carousel-track" data-bd-carousel-track>
 *       <div class="bd-carousel-slide">…</div>
 *     </div>
 *     <div class="bd-carousel-controls">
 *       <button type="button" class="button" data-variant="outline"
 *               data-icon-only data-size="small" data-bd-carousel-prev
 *               aria-label="Previous slide">…</button>
 *       <span class="bd-carousel-count" data-bd-carousel-count></span>
 *       <button type="button" … data-bd-carousel-next aria-label="Next slide">…</button>
 *     </div>
 *   </div>
 *
 * API:
 *   window.initBdCarousel(scope)   binds every carousel in scope (or scope
 *                                  itself); bound ones are skipped
 *   window.bdCarouselGoTo(root, index, { instant })
 *                                  moves to a slide; instant skips the smooth
 *                                  scroll (used when a lightbox opens)
 *   bd-carousel:change             bubbles from the root after the current
 *                                  slide changes; detail { index, count }
 *
 * Lifecycle: starts on DOMContentLoaded and on bd:after-nav (the arriving
 * container). Every listener lives on an element inside the carousel, so a
 * swapped-out container takes its listeners with it: nothing to release.
 */

(function () {
  'use strict';

  var VERSION = '1.1.0';
  var ROOT = '[data-bd-carousel]';
  // How long the row must rest before its position is spoken.
  var ANNOUNCE_DELAY = 300;
  // How far a mouse drag must travel, in pixels, to move to the next slide.
  var DRAG_THRESHOLD = 60;

  //
  //------- Utilities -------//
  //

  function slidesOf(root) {
    var track = root.querySelector('[data-bd-carousel-track]');
    return track ? Array.prototype.slice.call(track.children) : [];
  }

  // The slide whose start sits nearest the track's scroll position. Reading
  // positions rather than counting scroll steps keeps the count right after a
  // free swipe, a resize or a snap that landed between slides.
  function currentIndex(root) {
    var track = root.querySelector('[data-bd-carousel-track]');
    var slides = slidesOf(root);
    if (!track || !slides.length) return 0;
    // At the end of the scroll the last slide is current, even when a
    // fractional per-view stops the row before its start reaches the edge.
    if (track.scrollLeft >= track.scrollWidth - track.clientWidth - 1 && track.scrollWidth > track.clientWidth) {
      return slides.length - 1;
    }
    var start = track.getBoundingClientRect().left;
    var best = 0;
    var bestDistance = Infinity;
    slides.forEach(function measure(slide, i) {
      var distance = Math.abs(slide.getBoundingClientRect().left - start);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = i;
      }
    });
    return best;
  }

  function reducedMotion() {
    return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  //
  //------- State -------//
  //

  // Paints the count and the button states, and announces a change. Runs on
  // every settle, so it compares against the last index it painted.
  function sync(root) {
    var slides = slidesOf(root);
    var count = slides.length;
    var index = currentIndex(root);
    var label = count ? (index + 1) + ' / ' + count : '';

    root.querySelectorAll('[data-bd-carousel-count]').forEach(function paint(el) {
      if (el.textContent !== label) el.textContent = label;
    });
    root.querySelectorAll('[data-bd-carousel-prev]').forEach(function edge(btn) {
      btn.setAttribute('aria-disabled', String(index <= 0));
    });
    root.querySelectorAll('[data-bd-carousel-next]').forEach(function edge(btn) {
      btn.setAttribute('aria-disabled', String(index >= count - 1));
    });

    // The row has arrived where it was sent; the next press counts from here.
    if (root.bdCarouselTarget === index) root.bdCarouselTarget = null;

    if (root.bdCarouselIndex !== index) {
      root.bdCarouselIndex = index;
      announce(root, index, count);
      root.dispatchEvent(new CustomEvent('bd-carousel:change', {
        bubbles: true,
        detail: { index: index, count: count }
      }));
    }
  }

  // The visible count changes every frame of a long glide; the spoken one
  // waits for the row to settle, so a jump from 1 to 8 is heard once, as
  // words ("Slide 8 of 8") rather than "8 slash 8".
  function announce(root, index, count) {
    var live = root.querySelector('[data-bd-carousel-live]');
    if (!live) return;
    window.clearTimeout(root.bdCarouselAnnounce);
    root.bdCarouselAnnounce = window.setTimeout(function speak() {
      live.textContent = (root.dataset.bdCarouselNoun || 'Slide') + ' ' + (index + 1) + ' of ' + count;
    }, ANNOUNCE_DELAY);
  }

  //
  //------- Movement -------//
  //

  function goTo(root, index, options) {
    var track = root.querySelector('[data-bd-carousel-track]');
    var slides = slidesOf(root);
    if (!track || !slides.length) return;
    var clamped = Math.max(0, Math.min(index, slides.length - 1));
    var target = slides[clamped];
    root.bdCarouselTarget = clamped;
    var instant = (options && options.instant) || reducedMotion();
    var left = track.scrollLeft + target.getBoundingClientRect().left - track.getBoundingClientRect().left;
    // 'instant', not 'auto': auto follows the track's CSS scroll-behavior,
    // which is smooth, so the row would glide where it should jump.
    track.scrollTo({ left: left, behavior: instant ? 'instant' : 'smooth' });
    // An instant move fires no settling scroll in every engine, so paint now.
    if (instant) sync(root);
  }

  // A second press while the row is still gliding counts from where it is
  // heading, not from where it happens to be, so no press is lost.
  function step(root, delta) {
    var from = root.bdCarouselTarget != null ? root.bdCarouselTarget : currentIndex(root);
    goTo(root, from + delta);
  }

  //
  //------- Handlers -------//
  //

  function handleClick(event) {
    var root = event.currentTarget;
    var btn = event.target.closest('[data-bd-carousel-prev], [data-bd-carousel-next]');
    if (!btn || !root.contains(btn) || btn.getAttribute('aria-disabled') === 'true') return;
    step(root, btn.hasAttribute('data-bd-carousel-next') ? 1 : -1);
  }

  // Arrow keys move one slide, Home and End jump to the ends. A text field
  // inside a slide keeps its own arrow keys.
  function handleKeydown(event) {
    if (event.target.closest('input, textarea, select, [contenteditable="true"]')) return;
    var root = event.currentTarget;
    var moves = { ArrowLeft: -1, ArrowRight: 1 };
    if (event.key in moves) {
      event.preventDefault();
      step(root, moves[event.key]);
    } else if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      goTo(root, event.key === 'Home' ? 0 : slidesOf(root).length - 1);
    }
  }

  // Focus landing in a slide brings the whole slide into view.
  function handleFocusin(event) {
    var root = event.currentTarget;
    var slides = slidesOf(root);
    for (var i = 0; i < slides.length; i += 1) {
      if (slides[i].contains(event.target)) {
        if (i !== currentIndex(root)) goTo(root, i);
        return;
      }
    }
  }

  // Mouse drag (data-bd-carousel-drag). Touch and trackpads scroll the track
  // natively; a mouse cannot, so a drag moves it by hand and lets go onto a
  // slide: past DRAG_THRESHOLD it steps one way, short of it it settles back.
  // Snap is held off while the pointer is down, or the row would fight it.
  function handleDragStart(event) {
    if (event.pointerType !== 'mouse' || event.button !== 0) return;
    var track = event.currentTarget;
    var root = track.closest(ROOT);
    root.bdCarouselDrag = { x: event.clientX, left: track.scrollLeft, from: currentIndex(root), moved: false };
  }

  function handleDragMove(event) {
    var track = event.currentTarget;
    var root = track.closest(ROOT);
    var drag = root.bdCarouselDrag;
    if (!drag) return;
    // The button came up where the track never heard it: end the drag there.
    if (!(event.buttons & 1)) {
      endDrag(root, track, 0);
      return;
    }
    var dx = event.clientX - drag.x;
    if (!drag.moved && Math.abs(dx) < 4) return;
    if (!drag.moved) {
      drag.moved = true;
      track.classList.add('is-dragging');
      // Captured only once it is a drag, so a plain click still reaches a link.
      track.setPointerCapture(event.pointerId);
    }
    track.scrollLeft = drag.left - dx;
  }

  function handleDragEnd(event) {
    var track = event.currentTarget;
    var root = track.closest(ROOT);
    var drag = root.bdCarouselDrag;
    if (!drag) return;
    // A cancel has no real release point: settle back where the drag began.
    endDrag(root, track, event.type === 'pointerup' ? event.clientX - drag.x : 0);
    if (!drag.moved || event.type !== 'pointerup') return;
    // The click that ends a drag is not a press on what lies under it.
    function swallow(click) {
      click.preventDefault();
      click.stopPropagation();
    }
    track.addEventListener('click', swallow, { capture: true, once: true });
    // A release with no click after it (off the window) must not eat a later one.
    window.setTimeout(function dropSwallow() {
      track.removeEventListener('click', swallow, { capture: true });
    }, 0);
  }

  function endDrag(root, track, dx) {
    var drag = root.bdCarouselDrag;
    root.bdCarouselDrag = null;
    if (!drag.moved) return;
    track.classList.remove('is-dragging');
    goTo(root, Math.abs(dx) > DRAG_THRESHOLD ? drag.from + (dx < 0 ? 1 : -1) : drag.from);
  }

  // Scroll fires on every frame of a swipe; paint once per frame at most.
  function handleScroll(event) {
    var root = event.currentTarget.closest(ROOT);
    if (!root || root.bdCarouselFrame) return;
    root.bdCarouselFrame = window.requestAnimationFrame(function paintFrame() {
      root.bdCarouselFrame = 0;
      sync(root);
    });
  }

  //
  //------- Initialize -------//
  //

  function bind(root) {
    if (root.dataset.bdCarouselBound) return false;
    var track = root.querySelector('[data-bd-carousel-track]');
    if (!track) {
      console.warn('[bd-carousel] no [data-bd-carousel-track] inside', root);
      return false;
    }
    root.dataset.bdCarouselBound = 'true';
    // The visible count is for the eye; a hidden polite region speaks it.
    root.querySelectorAll('[data-bd-carousel-count]').forEach(function quiet(el) {
      el.setAttribute('aria-hidden', 'true');
    });
    if (root.querySelector('[data-bd-carousel-count]') && !root.querySelector('[data-bd-carousel-live]')) {
      var live = document.createElement('span');
      live.className = 'bd-carousel-live';
      live.setAttribute('data-bd-carousel-live', '');
      live.setAttribute('aria-live', 'polite');
      live.setAttribute('aria-atomic', 'true');
      root.appendChild(live);
    }
    // Binding is not a move: start from where the row is, silently.
    root.bdCarouselIndex = currentIndex(root);
    root.addEventListener('click', handleClick);
    root.addEventListener('keydown', handleKeydown);
    root.addEventListener('focusin', handleFocusin);
    track.addEventListener('scroll', handleScroll, { passive: true });
    if (root.hasAttribute('data-bd-carousel-drag')) {
      // Pressing the row takes focus into it, so the arrow keys work after a
      // drag. Only where buttons give the keyboard its own way in: -1 takes
      // the track itself out of the tab order.
      if (!track.hasAttribute('tabindex') && root.querySelector('button')) track.setAttribute('tabindex', '-1');
      track.addEventListener('pointerdown', handleDragStart);
      track.addEventListener('pointermove', handleDragMove);
      track.addEventListener('pointerup', handleDragEnd);
      track.addEventListener('pointercancel', handleDragEnd);
      track.addEventListener('lostpointercapture', handleDragEnd);
      // An image's own drag would carry it off as a file instead.
      track.addEventListener('dragstart', function noNativeDrag(e) { e.preventDefault(); });
    }
    // However the row stopped (a swipe can cut a glide short), the next
    // press counts from where it is.
    track.addEventListener('scrollend', function settle() {
      root.bdCarouselTarget = null;
      sync(root);
    });
    sync(root);
    return true;
  }

  function initBdCarousel(scope) {
    var base = scope || document;
    var roots = base.matches && base.matches(ROOT) ? [base] : base.querySelectorAll(ROOT);
    var bound = 0;
    Array.prototype.forEach.call(roots, function each(root) {
      if (bind(root)) bound += 1;
    });
    if (bound) console.log('[bd-carousel] v' + VERSION + ' — ' + bound + ' bound');
  }

  window.initBdCarousel = initBdCarousel;
  window.bdCarouselGoTo = goTo;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function initOnReady() {
      initBdCarousel();
    });
  } else {
    initBdCarousel();
  }

  document.addEventListener('bd:after-nav', function initAfterNav(event) {
    initBdCarousel(event.detail && event.detail.container);
  });
})();
