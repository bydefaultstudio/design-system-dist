/* @bydefaultstudio/design-system v9.4.1 */
/**
 * Word search — a levelled word search card
 *
 * Renders every .word-search on the page from the JSON inside it: the site's
 * level ramp and its themes. Each site passes its own data, so tuning
 * difficulty is a site edit, never an engine release.
 *
 *   <div class="word-search" data-size="small">
 *     <script type="application/json">{ "ramp": [...], "themes": [...] }</script>
 *   </div>
 *
 * Two parts in one file, so a site loads one script:
 *   1. The engine: pure, no DOM. Seeded grids (the same level, size and theme
 *      always give the same puzzle), the ramp's direction and length rules,
 *      snapping a drag to a straight line, matching it to a placed word.
 *   2. The card: header, game (level, timer, grid, paused cover), hidden
 *      words, how to play, and a polite live region for finds and misses.
 *
 * Progress is one counter in localStorage, shared by every size on the site.
 * The How to play accordion needs accordion.js on the page.
 *
 * Built from the studio's playground word search (engine and drag logic).
 *
 * @version 1.1.0
 */
(function () {

  //
  //------- 1. Engine -------//
  //

  // The size sets the grid and how many of the level's words fit; the level
  // sets everything else. From the design's "What a size sets" table.
  var SIZES = {
    small:  { rows: 7,  cols: 7,  count: 5 },
    narrow: { rows: 11, cols: 7,  count: 6 },
    large:  { rows: 12, cols: 12, count: 8 }
  };

  // [dr, dc]. "diagonals" adds the two that still read left to right; "all"
  // adds every reversed direction too.
  var DIRECTION_SETS = {
    "across-down": [[0, 1], [1, 0]],
    "diagonals":   [[0, 1], [1, 0], [1, 1], [-1, 1]],
    "all":         [[0, 1], [1, 0], [1, 1], [-1, 1], [0, -1], [-1, 0], [-1, -1], [1, -1]]
  };

  var ALL_DIRECTIONS = DIRECTION_SETS.all;
  var ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  var THEME_MAX = 32;
  var DESCRIPTION_MAX = 80;
  var ATTEMPTS = 60;
  // The smallest a cell may be (WCAG 2.5.8). A large card plays as narrow
  // when its 12 columns would fall under it.
  var TARGET_MIN = 24;

  // FNV-1a: a stable number from a string, for the seed.
  function hash(str) {
    var h = 2166136261;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  // mulberry32: a small seeded generator, so a puzzle repeats exactly.
  function seededRandom(seed) {
    var a = seed >>> 0;
    return function next() {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function randInt(rand, n) {
    return Math.floor(rand() * n);
  }

  function normalise(word) {
    return String(word).toUpperCase().replace(/[^A-Z]/g, "");
  }

  // Ramp step for a level: past the end of the ramp, the last step holds and
  // only the theme changes.
  function stepFor(ramp, level) {
    return ramp[Math.min(level, ramp.length) - 1];
  }

  function themeFor(themes, level) {
    return themes[(level - 1) % themes.length];
  }

  // The words that suit this step and size, in the theme's own order. A
  // seeded shuffle picks which, so the list still reads as the site wrote it.
  function pickWords(theme, step, size, rand) {
    var longest = Math.min(step.longest || Infinity, Math.max(size.rows, size.cols));
    var seen = {};
    var eligible = [];
    (theme.words || []).forEach(function (raw) {
      var word = normalise(raw);
      if (word.length < 2 || word.length > longest || seen[word]) return;
      seen[word] = true;
      eligible.push({ word: word, label: String(raw).trim() });
    });
    var order = eligible.map(function (entry, i) { return i; });
    for (var i = order.length - 1; i > 0; i--) {
      var j = randInt(rand, i + 1);
      var swap = order[i]; order[i] = order[j]; order[j] = swap;
    }
    var chosen = order.slice(0, size.count).sort(function (a, b) { return a - b; });
    return chosen.map(function (i) { return eligible[i]; });
  }

  function emptyGrid(rows, cols) {
    var grid = [];
    for (var r = 0; r < rows; r++) {
      grid.push([]);
      for (var c = 0; c < cols; c++) grid[r].push("");
    }
    return grid;
  }

  // A word fits where every cell is in bounds and empty or already holds the
  // same letter, so crossing words share letters.
  function fits(grid, word, r0, c0, dir) {
    for (var i = 0; i < word.length; i++) {
      var r = r0 + dir[0] * i;
      var c = c0 + dir[1] * i;
      if (r < 0 || r >= grid.length || c < 0 || c >= grid[0].length) return false;
      if (grid[r][c] !== "" && grid[r][c] !== word[i]) return false;
    }
    return true;
  }

  // Every legal spot, then a seeded pick: an exhaustive list rather than
  // random probing, so a word that fits anywhere is always placed.
  function placeWord(grid, word, dirs, rand) {
    var options = [];
    for (var d = 0; d < dirs.length; d++) {
      for (var r = 0; r < grid.length; r++) {
        for (var c = 0; c < grid[0].length; c++) {
          if (fits(grid, word, r, c, dirs[d])) options.push([r, c, dirs[d]]);
        }
      }
    }
    if (!options.length) return null;
    var pick = options[randInt(rand, options.length)];
    var cells = [];
    for (var i = 0; i < word.length; i++) {
      var rr = pick[0] + pick[2][0] * i;
      var cc = pick[1] + pick[2][1] * i;
      grid[rr][cc] = word[i];
      cells.push({ r: rr, c: cc });
    }
    return { word: word, dir: pick[2], cells: cells };
  }

  // How many distinct runs spell the word in any of the eight directions. A
  // palindrome read both ways over the same cells counts once.
  function countOccurrences(grid, word) {
    var found = {};
    for (var d = 0; d < ALL_DIRECTIONS.length; d++) {
      var dir = ALL_DIRECTIONS[d];
      for (var r = 0; r < grid.length; r++) {
        for (var c = 0; c < grid[0].length; c++) {
          var cells = [];
          for (var i = 0; i < word.length; i++) {
            var rr = r + dir[0] * i;
            var cc = c + dir[1] * i;
            if (rr < 0 || rr >= grid.length || cc < 0 || cc >= grid[0].length) break;
            if (grid[rr][cc] !== word[i]) break;
            cells.push(rr + ":" + cc);
          }
          if (cells.length === word.length) found[cells.slice().sort().join("|")] = true;
        }
      }
    }
    return Object.keys(found).length;
  }

  // One attempt at a finished grid, or null. Longest words go first, while
  // the board has the most room. Filler is random A to Z, or from the words'
  // own letters (harder: the spare letters look like the answers). A grid
  // where any word turns up twice is refused: a player who finds the copy
  // would be told they were wrong.
  function generate(words, rows, cols, dirs, filler, rand) {
    var grid = emptyGrid(rows, cols);
    var ordered = words.slice().sort(function (a, b) { return b.length - a.length; });
    var placements = [];
    for (var w = 0; w < ordered.length; w++) {
      var placement = placeWord(grid, ordered[w], dirs, rand);
      if (!placement) return null;
      placements.push(placement);
    }
    var pool = filler === "words" ? words.join("") : ALPHABET;
    for (var r = 0; r < rows; r++) {
      for (var c = 0; c < cols; c++) {
        if (grid[r][c] === "") grid[r][c] = pool.charAt(randInt(rand, pool.length));
      }
    }
    for (var i = 0; i < words.length; i++) {
      if (countOccurrences(grid, words[i]) !== 1) return null;
    }
    return { grid: grid, placements: placements };
  }

  // A whole level: step, theme, chosen words and grid, seeded from the level,
  // size and theme so every visitor on that level sees the same puzzle. If a
  // set of words will not fit after every attempt, it drops a word and tries
  // again rather than showing nothing.
  function buildLevel(data, level, sizeName) {
    var size = SIZES[sizeName] || SIZES.small;
    var step = stepFor(data.ramp, level);
    var theme = themeFor(data.themes, level);
    var dirs = DIRECTION_SETS[step.directions] || DIRECTION_SETS["across-down"];
    var seed = hash(level + "|" + sizeName + "|" + theme.title);
    var entries = pickWords(theme, step, size, seededRandom(seed));

    while (entries.length) {
      var words = entries.map(function (e) { return e.word; });
      for (var a = 0; a < ATTEMPTS; a++) {
        var result = generate(words, size.rows, size.cols, dirs, step.filler, seededRandom(seed + a + 1));
        if (result) {
          return {
            level: level,
            size: sizeName,
            rows: size.rows,
            cols: size.cols,
            step: step,
            theme: theme,
            entries: entries,
            grid: result.grid,
            placements: result.placements
          };
        }
      }
      entries = entries.slice(0, -1);
    }
    return null;
  }

  // Snap a freehand drag to a straight run along the nearest of the eight
  // directions. The 2x wedges split each quadrant into across, diagonal and
  // down, so a slightly-off drag still resolves to a clean line.
  function snapRun(start, end, rows, cols) {
    var dr = end.r - start.r;
    var dc = end.c - start.c;
    var adr = Math.abs(dr);
    var adc = Math.abs(dc);
    if (adr === 0 && adc === 0) return [{ r: start.r, c: start.c }];
    var stepR = Math.sign(dr);
    var stepC = Math.sign(dc);
    var len;
    if (adr > adc * 2) { stepC = 0; len = adr + 1; }
    else if (adc > adr * 2) { stepR = 0; len = adc + 1; }
    else { len = Math.max(adr, adc) + 1; }
    var run = [];
    for (var i = 0; i < len; i++) {
      var r = start.r + stepR * i;
      var c = start.c + stepC * i;
      if (r < 0 || r >= rows || c < 0 || c >= cols) break;
      run.push({ r: r, c: c });
    }
    return run;
  }

  function sameRun(a, b) {
    if (a.length !== b.length) return false;
    for (var i = 0; i < a.length; i++) {
      if (a[i].r !== b[i].r || a[i].c !== b[i].c) return false;
    }
    return true;
  }

  // A run matches a placed word forwards or reversed, so a word can be
  // dragged from either end.
  function matchRun(run, placements) {
    if (!run || run.length < 2) return null;
    for (var i = 0; i < placements.length; i++) {
      var cells = placements[i].cells;
      if (sameRun(run, cells) || sameRun(run, cells.slice().reverse())) return placements[i];
    }
    return null;
  }

  // Author mistakes, as plain sentences for the console. Returns [] when the
  // data is fine. A missing ramp or themes list is fatal; the rest warn.
  function validate(data) {
    var problems = [];
    if (!data || !Array.isArray(data.ramp) || !data.ramp.length) problems.push("needs a ramp with at least one step");
    if (!data || !Array.isArray(data.themes) || !data.themes.length) problems.push("needs at least one theme");
    if (problems.length) return problems;
    data.ramp.forEach(function (step, i) {
      if (!DIRECTION_SETS[step.directions]) {
        problems.push("ramp step " + (i + 1) + ': directions must be "across-down", "diagonals" or "all"');
      }
    });
    data.themes.forEach(function (theme, i) {
      var name = '"' + (theme.title || "theme " + (i + 1)) + '"';
      if (!theme.title) problems.push("theme " + (i + 1) + " has no title");
      if (theme.title && theme.title.length > THEME_MAX) problems.push(name + " is over " + THEME_MAX + " characters, so it runs past two lines");
      if (theme.description && theme.description.length > DESCRIPTION_MAX) problems.push(name + " has a description over " + DESCRIPTION_MAX + " characters");
      var short = (theme.words || []).filter(function (w) { var n = normalise(w).length; return n >= 2 && n <= 7; });
      if ((theme.words || []).length < 8) problems.push(name + " has fewer than 8 words");
      if (short.length < 5) problems.push(name + " has fewer than 5 words of 7 letters or fewer, so the small grid cannot fill");
    });
    return problems;
  }

  //
  //------- 2. Card -------//
  //

  var ICONS = {
    "play-filled": '<svg width="100%" height="100%" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M19 11.1357V12.8643L7.50391 20L6 19V5L7.50391 4L19 11.1357Z" fill="currentColor"/></svg>',
    "pause": '<svg width="100%" height="100%" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M13 19V5H19V19H13ZM5 19V5H11V19H5Z" fill="currentColor"/></svg>',
    "chevron-down": '<svg width="100%" height="100%" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 16.4L6 10.4L7.4 9L10.5858 12.1858C11.3668 12.9668 12.6332 12.9668 13.4142 12.1858L16.6 9L18 10.4L12 16.4Z" fill="currentColor"/></svg>',
    "arrow-right": '<svg width="100%" height="100%" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M14.4679 14.7071C15.0979 14.0771 14.6517 13 13.7608 13H4V11H13.7608C14.6517 11 15.0979 9.92286 14.4679 9.29289L10.575 5.4L12 4L20 12L12 20L10.575 18.6L14.4679 14.7071Z" fill="currentColor"/></svg>'
  };

  var HOW_TO_PLAY = "Drag across a word, or tap its first and last letter. Tap a word in the list to see where it hides. On a keyboard, arrow keys move, Enter or Space starts and ends a word, and Escape drops it.";

  // Marks are drawn in a viewBox of 100 units a cell.
  var CELL = 100;

  var instance = 0;

  function icon(name) {
    return '<span class="svg-icn" data-icon="' + name + '" aria-hidden="true">' + ICONS[name] + "</span>";
  }

  function formatTime(totalSeconds) {
    var s = Math.max(0, Math.floor(totalSeconds));
    return String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0");
  }

  function titleCase(letters) {
    return letters.charAt(0) + letters.slice(1).toLowerCase();
  }

  function numberWord(n) {
    var words = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight"];
    return words[n] || String(n);
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  // Storage can be blocked (private modes, policies). Progress is a nicety:
  // without it, every visit starts at level 1.
  function readLevel(key) {
    try {
      var saved = JSON.parse(window.localStorage.getItem(key) || "null");
      return saved && saved.level > 0 ? Math.floor(saved.level) : 0;
    } catch (e) {
      return 0;
    }
  }

  function writeLevel(key, level) {
    try { window.localStorage.setItem(key, JSON.stringify({ level: level })); } catch (e) { /* storage blocked */ }
  }

  function readData(root) {
    var script = root.querySelector(':scope > script[type="application/json"]');
    if (!script) return null;
    try {
      return JSON.parse(script.textContent);
    } catch (e) {
      console.error("[word-search] the JSON inside .word-search does not parse: " + e.message);
      return null;
    }
  }

  // The card's fixed parts, built once. A new level refills them, so focus,
  // the accordion and the live region survive between levels.
  function buildShell(root, id, open, headingLevel) {
    var shell = {};

    var header = el("header", "word-search-header");
    header.appendChild(el("p", "word-search-name eyebrow", "Word search"));
    shell.title = el("h" + headingLevel, "word-search-title");
    shell.title.id = id + "-title";
    shell.title.tabIndex = -1;
    shell.description = el("p", "word-search-description");
    header.appendChild(shell.title);
    header.appendChild(shell.description);

    var game = el("div", "word-search-game");
    var bar = el("div", "word-search-bar");
    shell.level = el("p", "word-search-level eyebrow");
    shell.timer = el("button", "button word-search-timer");
    shell.timer.type = "button";
    shell.timer.setAttribute("data-variant", "transparent");
    shell.timer.setAttribute("data-size", "xsmall");
    shell.stopped = el("p", "word-search-stopped");
    bar.appendChild(shell.level);
    bar.appendChild(shell.timer);
    bar.appendChild(shell.stopped);

    shell.board = el("div", "word-search-board");
    shell.grid = el("div", "word-search-grid");
    shell.grid.setAttribute("role", "grid");
    shell.grid.setAttribute("aria-multiselectable", "true");
    shell.grid.setAttribute("aria-describedby", id + "-help-text");
    shell.marks = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    shell.marks.setAttribute("class", "word-search-marks");
    shell.marks.setAttribute("aria-hidden", "true");
    shell.cover = el("button", "word-search-cover");
    shell.cover.type = "button";
    shell.cover.innerHTML = icon("play-filled") + '<span class="word-search-cover-title">Paused</span><span class="word-search-cover-hint" aria-hidden="true">Tap to resume</span><span class="visually-hidden">Resume</span>';
    shell.board.appendChild(shell.grid);
    shell.board.appendChild(shell.marks);
    shell.board.appendChild(shell.cover);
    game.appendChild(bar);
    game.appendChild(shell.board);

    var words = el("div", "word-search-words");
    var head = el("div", "word-search-words-head");
    shell.heading = el("h" + (headingLevel + 1), "word-search-heading");
    shell.heading.id = id + "-heading";
    shell.count = el("p", "word-search-count");
    head.appendChild(shell.heading);
    head.appendChild(shell.count);
    shell.list = el("ul", "word-search-list");
    shell.result = el("div", "word-search-result");
    shell.resultText = el("p", "word-search-result-text");
    shell.next = el("button", "button word-search-next");
    shell.next.type = "button";
    shell.next.setAttribute("data-size", "xsmall");
    shell.result.appendChild(shell.resultText);
    shell.result.appendChild(shell.next);
    words.appendChild(head);
    words.appendChild(shell.list);
    words.appendChild(shell.result);

    var help = el("div", "accordion word-search-help");
    help.setAttribute("data-size", "compact");
    var item = el("div", "accordion-item");
    var trigger = el("button", "accordion-header");
    trigger.type = "button";
    trigger.setAttribute("aria-expanded", open ? "true" : "false");
    if (open) item.classList.add("is-open");
    trigger.setAttribute("aria-controls", id + "-help");
    trigger.innerHTML = '<span class="accordion-title">How to play</span>' + icon("chevron-down");
    var content = el("div", "accordion-content");
    content.id = id + "-help";
    content.setAttribute("role", "region");
    content.setAttribute("aria-label", "How to play");
    var inner = el("div", "accordion-inner");
    var body = el("div", "accordion-body");
    var helpText = el("p", "word-search-help-text", HOW_TO_PLAY);
    helpText.id = id + "-help-text";
    body.appendChild(helpText);
    inner.appendChild(body);
    content.appendChild(inner);
    item.appendChild(trigger);
    item.appendChild(content);
    help.appendChild(item);

    shell.status = el("p", "visually-hidden");
    shell.status.setAttribute("role", "status");

    root.appendChild(header);
    root.appendChild(game);
    root.appendChild(words);
    root.appendChild(help);
    root.appendChild(shell.status);
    return shell;
  }

  function mountWordSearch(root) {
    var data = readData(root);
    if (!data) return false;
    var problems = validate(data);
    var fatal = !Array.isArray(data.ramp) || !data.ramp.length || !Array.isArray(data.themes) || !data.themes.length;
    problems.forEach(function (p) { console.warn("[word-search] " + p); });
    if (fatal) return false;

    var declaredSize = SIZES[root.getAttribute("data-size")] ? root.getAttribute("data-size") : "small";
    var sizeName = sizeForWidth();
    // The page's heading outline: the title takes this level, Hidden words
    // the next. 1 to 5, so the second never passes h6.
    var headingAttr = root.getAttribute("data-heading-level");
    var headingLevel = parseInt(headingAttr, 10);
    if (isNaN(headingLevel)) {
      if (headingAttr !== null) console.warn('[word-search] data-heading-level "' + headingAttr + '" is not a number; using 2');
      headingLevel = 2;
    } else if (headingLevel < 1 || headingLevel > 5) {
      // The nearest level keeps the outline closest to what was meant.
      var clamped = Math.min(5, Math.max(1, headingLevel));
      console.warn('[word-search] data-heading-level "' + headingAttr + '" is outside 1 to 5; using ' + clamped);
      headingLevel = clamped;
    }
    var storageKey = data.storageKey || "word-search";
    var id = "word-search-" + (++instance);
    var firstVisit = readLevel(storageKey) === 0;
    var shell = buildShell(root, id, firstVisit, headingLevel);

    // Level state, reset by loadLevel.
    var puzzle = null;
    var cellEls = [];
    var state = {};
    var focus = { r: 0, c: 0 };

    // Timer: running time is banked on every pause, so a hidden tab never
    // counts against the player.
    var timer = { running: false, banked: 0, since: 0, tick: null };

    // Drag and keyboard selection.
    var anchor = null;
    var currentRun = [];
    var pointerActive = false;
    var pendingPoint = null;
    var frameQueued = false;
    var missTimeout = null;
    var selectionMark = null;
    var sayTimeout = null;
    // When a pointer last let go. Its own click follows within a few
    // milliseconds and is skipped; a screen reader's click comes alone.
    var lastPointerUp = -Infinity;

    if (window.initAccordion) window.initAccordion(root);

    shell.timer.addEventListener("click", onTimerClick);
    shell.cover.addEventListener("click", resume);
    shell.next.addEventListener("click", onNextClick);
    shell.grid.addEventListener("pointerdown", onPointerDown);
    shell.grid.addEventListener("pointermove", onPointerMove);
    shell.grid.addEventListener("pointerup", onPointerUp);
    shell.grid.addEventListener("pointercancel", onPointerCancel);
    shell.grid.addEventListener("keydown", onGridKeydown);
    shell.grid.addEventListener("click", onGridClick);
    shell.list.addEventListener("click", onWordClick);
    document.addEventListener("visibilitychange", onVisibilityChange);

    // Zoom or a turned phone can narrow a built card: a large one rebuilds as
    // narrow when its cells would drop under TARGET_MIN, and as large again.
    var resizeObserver = typeof ResizeObserver === "function" ? new ResizeObserver(onResize) : null;
    if (resizeObserver) resizeObserver.observe(root);

    loadLevel(Math.max(1, readLevel(storageKey)));

    // Only large changes. A width of 0 (the card is hidden, say in a closed
    // tab) keeps the size it is playing at, so hiding it loses nothing.
    // Measured inside the card's padding, so a theme's own spacing counts;
    // each column also carries a 1px rule. Back to large needs a cell's
    // width more, so a card sized by its content cannot flip back and forth.
    function sizeForWidth() {
      if (declaredSize !== "large") return declaredSize;
      var width = root.clientWidth;
      if (!width) return sizeName || declaredSize;
      var style = getComputedStyle(root);
      var inner = width - (parseFloat(style.paddingLeft) || 0) - (parseFloat(style.paddingRight) || 0);
      var needed = SIZES.large.cols * (TARGET_MIN + 1) + (sizeName === "narrow" ? TARGET_MIN : 0);
      return inner < needed ? "narrow" : "large";
    }

    // The two sizes build different grids and word lists, so the level
    // starts again at its new size. A finished level waits for Play level.
    function onResize() {
      if (!root.isConnected) return onVisibilityChange();
      var next = sizeForWidth();
      if (next === sizeName) return;
      var previous = sizeName;
      sizeName = next;
      if (!puzzle || state.over) return;
      // A paused card has focus on the cover, which the rebuild hides.
      var active = document.activeElement;
      var hadFocus = shell.grid.contains(active) || active === shell.cover || active === shell.timer;
      if (!loadLevel(puzzle.level)) {
        sizeName = previous;
        return;
      }
      if (hadFocus) cellEls[0][0].focus();
      say("The board changed size, so level " + puzzle.level + " starts again.");
    }

    function loadLevel(level) {
      var built = buildLevel(data, level, sizeName);
      if (!built) {
        // The card keeps the level it has rather than breaking.
        console.error("[word-search] level " + level + " has no words that fit the " + sizeName + " grid");
        return false;
      }
      puzzle = built;
      if (puzzle.entries.length < SIZES[sizeName].count) {
        console.warn("[word-search] level " + level + ' ("' + puzzle.theme.title + '") has ' + puzzle.entries.length +
          " words that fit; the " + sizeName + " size shows " + SIZES[sizeName].count + ". Add shorter words to the theme.");
      }
      state = { found: {}, shown: {}, over: false };
      clearSelection();
      resetTimer();
      renderHeader();
      renderGrid();
      renderList();
      renderProgress();
      root.classList.remove("is-over");
      return true;
    }

    function renderHeader() {
      shell.title.textContent = puzzle.theme.title;
      shell.description.textContent = puzzle.theme.description || "";
      shell.description.hidden = !puzzle.theme.description;
      shell.level.textContent = "Level " + puzzle.level;
    }

    function renderGrid() {
      shell.grid.textContent = "";
      shell.grid.style.setProperty("--word-search-cols", puzzle.cols);
      shell.grid.style.setProperty("--word-search-rows", puzzle.rows);
      shell.grid.setAttribute("aria-label", "Letters, " + puzzle.cols + " across and " + puzzle.rows + " down");
      shell.marks.setAttribute("viewBox", "0 0 " + puzzle.cols * CELL + " " + puzzle.rows * CELL);
      shell.marks.textContent = "";
      cellEls = [];
      focus = { r: 0, c: 0 };
      for (var r = 0; r < puzzle.rows; r++) {
        var row = el("div", "word-search-row");
        row.setAttribute("role", "row");
        cellEls.push([]);
        for (var c = 0; c < puzzle.cols; c++) {
          var cell = el("div", "word-search-cell", puzzle.grid[r][c]);
          cell.setAttribute("role", "gridcell");
          cell.dataset.r = r;
          cell.dataset.c = c;
          cell.setAttribute("aria-selected", "false");
          cell.tabIndex = r === 0 && c === 0 ? 0 : -1;
          cellEls[r].push(cell);
          row.appendChild(cell);
        }
        shell.grid.appendChild(row);
      }
    }

    function renderList() {
      shell.list.textContent = "";
      puzzle.entries.forEach(function (entry) {
        var li = el("li");
        var button = el("button", "word-search-word", entry.label);
        button.type = "button";
        button.dataset.word = entry.word;
        li.appendChild(button);
        shell.list.appendChild(li);
        labelWord(button);
      });
    }

    function labelWord(button) {
      var word = button.dataset.word;
      var label = button.textContent;
      button.classList.toggle("is-found", !!state.found[word]);
      button.classList.toggle("is-shown", !!state.shown[word]);
      if (state.found[word]) button.setAttribute("aria-label", label + ", found");
      else if (state.shown[word]) button.setAttribute("aria-label", label + ", shown");
      else button.setAttribute("aria-label", "Show where " + label + " hides");
      if (state.found[word] || state.shown[word]) button.setAttribute("aria-disabled", "true");
      else button.removeAttribute("aria-disabled");
    }

    function counts() {
      return { found: Object.keys(state.found).length, shown: Object.keys(state.shown).length, total: puzzle.placements.length };
    }

    function renderProgress() {
      var n = counts();
      var solved = state.over && n.shown === 0;
      shell.heading.textContent = !state.over ? "Hidden words" : solved ? "Solved" : "Level over";
      var text = n.found + " of " + n.total;
      if (state.over && !solved) text += " found";
      else if (n.shown) text += " · " + n.shown + " shown";
      shell.count.textContent = text;
      shell.list.hidden = state.over;
      shell.result.hidden = !state.over;
      renderTimer();
    }

    //------- Timer -------//

    function elapsed() {
      return timer.banked + (timer.running ? (performance.now() - timer.since) / 1000 : 0);
    }

    function renderTimer() {
      var time = formatTime(elapsed());
      var paused = !timer.running && timer.banked > 0 && !state.over;
      shell.timer.hidden = state.over;
      shell.stopped.hidden = !state.over;
      shell.stopped.textContent = time;
      shell.timer.innerHTML = icon(timer.running ? "pause" : "play-filled") +
        '<span class="visually-hidden">' + (timer.running ? "Pause" : paused ? "Resume" : "Start") + "</span>" +
        '<span class="word-search-time">' + time + "</span>";
      shell.cover.hidden = !paused;
      shell.grid.inert = paused;
      root.classList.toggle("is-paused", paused);
    }

    function tick() {
      // A page change took the card away: stop, so nothing ticks on unseen.
      if (!root.isConnected) return onVisibilityChange();
      // Only the text: replacing the button's content every second would
      // re-announce it to a screen reader resting on it.
      var time = shell.timer.querySelector(".word-search-time");
      if (time) time.textContent = formatTime(elapsed());
    }

    function start() {
      if (timer.running || state.over) return;
      timer.running = true;
      timer.since = performance.now();
      timer.tick = setInterval(tick, 1000);
      renderTimer();
    }

    function pause() {
      if (!timer.running) return;
      // The grid goes inert, which would drop its focus to the page.
      var hadFocus = shell.grid.contains(document.activeElement) || document.activeElement === shell.timer;
      timer.banked = elapsed();
      timer.running = false;
      clearInterval(timer.tick);
      clearSelection();
      renderTimer();
      if (hadFocus) shell.cover.focus();
    }

    function resume() {
      start();
      if (cellEls.length) cellEls[focus.r][focus.c].focus();
    }

    function stopForGood() {
      timer.banked = elapsed();
      timer.running = false;
      clearInterval(timer.tick);
    }

    function resetTimer() {
      clearInterval(timer.tick);
      timer = { running: false, banked: 0, since: 0, tick: null };
    }

    function onTimerClick() {
      if (timer.running) {
        pause();
      } else {
        start();
      }
    }

    // Leaving the tab pauses the clock. The listener is on the document, so
    // a card swapped out by page navigation removes it here.
    function onVisibilityChange() {
      if (!root.isConnected) {
        document.removeEventListener("visibilitychange", onVisibilityChange);
        if (resizeObserver) resizeObserver.disconnect();
        resetTimer();
        return;
      }
      if (document.hidden) pause();
    }

    //------- Finding words -------//

    function say(message) {
      // Cleared first so the same sentence twice is still announced.
      shell.status.textContent = "";
      clearTimeout(sayTimeout);
      sayTimeout = window.setTimeout(function announce() { shell.status.textContent = message; }, 50);
    }

    function labelFor(word) {
      for (var i = 0; i < puzzle.entries.length; i++) {
        if (puzzle.entries[i].word === word) return puzzle.entries[i].label;
      }
      return titleCase(word);
    }

    function lettersOf(run) {
      return run.map(function (cell) { return puzzle.grid[cell.r][cell.c]; }).join("");
    }

    function checkRun(run) {
      if (run.length < 2) {
        // The start letter chosen again: the same as Escape.
        if (anchor) say("Word dropped.");
        clearSelection();
        return;
      }
      var placement = matchRun(run, puzzle.placements);
      if (!placement) {
        say(titleCase(lettersOf(run)) + " isn't one of the hidden words. Keep looking.");
        fadeSelection();
        return;
      }
      clearSelection();
      var label = labelFor(placement.word);
      if (state.found[placement.word] || state.shown[placement.word]) {
        say(label + " is already marked.");
        return;
      }
      state.found[placement.word] = true;
      drawMark(placement, false);
      refreshWord(placement.word);
      say("Found: " + label + ".");
      afterChange();
    }

    function onWordClick(e) {
      var button = e.target.closest(".word-search-word");
      if (!button || state.over) return;
      var word = button.dataset.word;
      if (state.found[word] || state.shown[word]) return;
      var placement = null;
      for (var i = 0; i < puzzle.placements.length; i++) {
        if (puzzle.placements[i].word === word) placement = puzzle.placements[i];
      }
      if (!placement) return;
      start();
      state.shown[word] = true;
      drawMark(placement, true);
      refreshWord(word);
      say("Shown: " + labelFor(word) + ".");
      afterChange();
    }

    function refreshWord(word) {
      var button = shell.list.querySelector('.word-search-word[data-word="' + word + '"]');
      if (button) labelWord(button);
    }

    function afterChange() {
      var n = counts();
      if (n.found + n.shown < n.total) {
        renderProgress();
        return;
      }
      finish();
    }

    // Solving or showing the last word ends the level and opens the next, so
    // a player who gives up still moves on.
    function finish() {
      var n = counts();
      var nextLevel = puzzle.level + 1;
      stopForGood();
      state.over = true;
      writeLevel(storageKey, nextLevel);
      root.classList.add("is-over");

      var nextTheme = themeFor(data.themes, nextLevel);
      var nextStep = stepFor(data.ramp, nextLevel);
      var changed = nextStep !== puzzle.step && nextStep.note ? " " + nextStep.note : "";
      if (n.shown === 0) {
        shell.resultText.textContent = "Done in " + formatTime(timer.banked) + ". Level " + nextLevel + " is open: " + nextTheme.title + "." + changed;
      } else {
        shell.resultText.textContent = numberWord(n.shown) + (n.shown === 1 ? " word" : " words") + " shown. Level " + nextLevel + " is open anyway.";
      }
      shell.next.innerHTML = "<span>Play level " + nextLevel + "</span>" + icon("arrow-right");
      renderProgress();
      say((n.shown === 0 ? "Solved. " : "Level over. ") + shell.resultText.textContent);
      // The list and the timer are hidden and the grid is finished; focus on
      // any of them moves to the button that leads on.
      var active = document.activeElement;
      if (active === shell.timer || shell.list.contains(active) || shell.grid.contains(active)) shell.next.focus();
    }

    // The title takes focus, so a keyboard or screen reader user starts the
    // new level at its theme.
    function onNextClick() {
      loadLevel(puzzle.level + 1);
      shell.title.focus();
    }

    //------- Marks -------//

    function centre(cell) {
      return { x: (cell.c + 0.5) * CELL, y: (cell.r + 0.5) * CELL };
    }

    // A capsule round a run of cells, in the marks layer's 100-unit space.
    // Square, it is the live selection's outline: the cells' own edges.
    function capsule(run, className, square) {
      var a = centre(run[0]);
      var b = centre(run[run.length - 1]);
      var length = Math.sqrt((b.x - a.x) * (b.x - a.x) + (b.y - a.y) * (b.y - a.y));
      var angle = Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI;
      var height = square ? CELL : CELL * 0.8;
      var pad = square ? CELL / 2 : CELL * 0.4;
      var rect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
      rect.setAttribute("class", className);
      rect.setAttribute("x", (-pad).toFixed(1));
      rect.setAttribute("y", (-height / 2).toFixed(1));
      rect.setAttribute("width", (length + pad * 2).toFixed(1));
      rect.setAttribute("height", height.toFixed(1));
      rect.setAttribute("rx", square ? "0" : (height / 2).toFixed(1));
      rect.setAttribute("transform", "translate(" + a.x.toFixed(1) + " " + a.y.toFixed(1) + ") rotate(" + angle.toFixed(2) + ")");
      return rect;
    }

    function drawMark(placement, shown) {
      shell.marks.appendChild(capsule(placement.cells, shown ? "word-search-mark is-shown" : "word-search-mark"));
      // The capsule is hidden from screen readers, so the letters say it.
      placement.cells.forEach(function (cell) {
        var node = cellEls[cell.r][cell.c];
        node.setAttribute("aria-label", node.textContent + (shown ? ", shown" : ", found"));
      });
    }

    //------- Selection -------//

    // Repaints the run; the anchor it grows from is left alone.
    function paintSelection(run) {
      unpaint();
      run.forEach(function (cell) {
        cellEls[cell.r][cell.c].classList.add("is-selected");
        cellEls[cell.r][cell.c].setAttribute("aria-selected", "true");
      });
      currentRun = run;
      if (run.length > 0) {
        selectionMark = capsule(run, "word-search-selection", true);
        shell.marks.appendChild(selectionMark);
      }
    }

    function unpaint() {
      if (missTimeout) {
        clearTimeout(missTimeout);
        missTimeout = null;
      }
      shell.grid.querySelectorAll(".is-selected").forEach(function (cell) {
        cell.classList.remove("is-selected", "is-missed");
        cell.setAttribute("aria-selected", "false");
      });
      if (selectionMark && selectionMark.parentNode) selectionMark.parentNode.removeChild(selectionMark);
      selectionMark = null;
      currentRun = [];
    }

    function clearSelection() {
      unpaint();
      anchor = null;
      shell.grid.classList.remove("is-selecting");
    }

    // A wrong run fades out where it is (the motion token's exit time), so
    // nothing on the card moves.
    function fadeSelection() {
      var cells = shell.grid.querySelectorAll(".is-selected");
      cells.forEach(function (cell) {
        cell.classList.add("is-missed");
        cell.setAttribute("aria-selected", "false");
      });
      if (selectionMark) selectionMark.classList.add("is-missed");
      // A theme may write the token in s or ms.
      var token = getComputedStyle(root).getPropertyValue("--motion-element-exit-duration").trim();
      var duration = (parseFloat(token) || 0) * (/ms$/.test(token) ? 1 : 1000);
      var mark = selectionMark;
      missTimeout = setTimeout(function removeMiss() {
        missTimeout = null;
        cells.forEach(function (cell) { cell.classList.remove("is-selected", "is-missed"); });
        if (mark && mark.parentNode) mark.parentNode.removeChild(mark);
        if (selectionMark === mark) selectionMark = null;
      }, duration);
      currentRun = [];
      anchor = null;
      shell.grid.classList.remove("is-selecting");
    }

    function cellFromEvent(target) {
      var cell = target && target.closest ? target.closest(".word-search-cell") : null;
      return cell && shell.grid.contains(cell) ? { r: +cell.dataset.r, c: +cell.dataset.c } : null;
    }

    function cellFromPoint(x, y) {
      var hit = cellFromEvent(document.elementFromPoint(x, y));
      if (hit) return hit;
      var rect = shell.grid.getBoundingClientRect();
      var c = Math.floor((x - rect.left) / (rect.width / puzzle.cols));
      var r = Math.floor((y - rect.top) / (rect.height / puzzle.rows));
      return { r: Math.max(0, Math.min(puzzle.rows - 1, r)), c: Math.max(0, Math.min(puzzle.cols - 1, c)) };
    }

    function onPointerDown(e) {
      if (state.over || e.button > 0) return;
      var cell = cellFromEvent(e.target);
      if (!cell) return;
      e.preventDefault();
      start();
      // A run already open (a tap, or Enter): this tap is its last letter, so
      // a word can be found without dragging (WCAG 2.5.7).
      if (anchor) return endRunAt(cell);
      startRunAt(cell);
      pointerActive = true;
      try { shell.grid.setPointerCapture(e.pointerId); } catch (err) { /* unsupported pointer */ }
    }

    function onPointerMove(e) {
      if (!pointerActive) return;
      pendingPoint = { x: e.clientX, y: e.clientY };
      if (frameQueued) return;
      frameQueued = true;
      requestAnimationFrame(processMove);
    }

    function processMove() {
      frameQueued = false;
      if (!pointerActive || !pendingPoint || !anchor) return;
      paintSelection(snapRun(anchor, cellFromPoint(pendingPoint.x, pendingPoint.y), puzzle.rows, puzzle.cols));
    }

    function onPointerUp(e) {
      lastPointerUp = e.timeStamp;
      if (!pointerActive) return;
      pointerActive = false;
      frameQueued = false;
      pendingPoint = null;
      try { shell.grid.releasePointerCapture(e.pointerId); } catch (err) { /* already released */ }
      // A tap, not a drag: keep the letter as the start of a run.
      if (currentRun.length === 1) return startedAt(anchor);
      checkRun(currentRun.slice());
    }

    function onPointerCancel(e) {
      lastPointerUp = e.timeStamp;
      pointerActive = false;
      clearSelection();
    }

    function startRunAt(cell) {
      clearSelection();
      anchor = cell;
      moveFocus(cell, false);
      shell.grid.classList.add("is-selecting");
      paintSelection([cell]);
    }

    function endRunAt(cell) {
      moveFocus(cell, false);
      checkRun(snapRun(anchor, cell, puzzle.rows, puzzle.cols));
    }

    // A click with no pointer press before it is a screen reader activating
    // a letter (VoiceOver's VO+Space, NVDA's Enter in browse mode): it works
    // as a tap, the first starting a word and the second ending it.
    function onGridClick(e) {
      if (e.timeStamp - lastPointerUp < 500) return;
      var cell = cellFromEvent(e.target);
      if (!cell || state.over) return;
      // Focus follows, so the arrow keys carry on from the chosen letter.
      cellEls[cell.r][cell.c].focus();
      start();
      if (anchor) return endRunAt(cell);
      startRunAt(cell);
      startedAt(cell, "Choose the last letter.");
    }

    function startedAt(cell, hint) {
      say("Started at " + puzzle.grid[cell.r][cell.c] + ". " + (hint || "Tap the last letter."));
    }

    function moveFocus(cell, giveFocus) {
      cellEls[focus.r][focus.c].tabIndex = -1;
      focus = cell;
      var target = cellEls[cell.r][cell.c];
      target.tabIndex = 0;
      if (giveFocus) target.focus();
    }

    // Arrow keys move the focus ring. Enter (or Space) starts a word at the
    // focused letter and ends it at the next; between the two, the run
    // follows the ring. Escape drops it.
    function onGridKeydown(e) {
      if (state.over) return;
      var moves = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
      if (moves[e.key]) {
        e.preventDefault();
        var r = Math.max(0, Math.min(puzzle.rows - 1, focus.r + moves[e.key][0]));
        var c = Math.max(0, Math.min(puzzle.cols - 1, focus.c + moves[e.key][1]));
        moveFocus({ r: r, c: c }, true);
        if (anchor) paintSelection(snapRun(anchor, focus, puzzle.rows, puzzle.cols));
        return;
      }
      if (e.key === "Home" || e.key === "End") {
        e.preventDefault();
        moveFocus({ r: focus.r, c: e.key === "Home" ? 0 : puzzle.cols - 1 }, true);
        if (anchor) paintSelection(snapRun(anchor, focus, puzzle.rows, puzzle.cols));
        return;
      }
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        start();
        if (!anchor) {
          startRunAt({ r: focus.r, c: focus.c });
          startedAt(anchor, "Move to the last letter and press Enter.");
        } else {
          checkRun(currentRun.slice());
        }
        return;
      }
      if (e.key === "Escape" && anchor) {
        e.preventDefault();
        clearSelection();
        say("Word dropped.");
      }
    }

    return true;
  }

  function initWordSearch(scopeOrEl) {
    var root = scopeOrEl || document;
    var bound = 0;
    var cards = Array.from(root.querySelectorAll(".word-search"));
    if (root.matches && root.matches(".word-search")) cards.unshift(root);
    cards.forEach(function (card) {
      if (card.dataset.wordSearchBound) return;
      card.dataset.wordSearchBound = "true";
      if (mountWordSearch(card)) bound++;
    });
    if (bound) console.log("[word-search] v1.1.0 — init (" + bound + ")");
  }

  // The engine rides on the init function, for tests and for a site that
  // wants to check its data before shipping it.
  initWordSearch.engine = {
    SIZES: SIZES,
    DIRECTION_SETS: DIRECTION_SETS,
    buildLevel: buildLevel,
    snapRun: snapRun,
    matchRun: matchRun,
    countOccurrences: countOccurrences,
    validate: validate
  };

  window.initWordSearch = initWordSearch;

  //
  //------- Initialize -------//
  //
  // Hard load and Barba's after-nav; the dataset guard makes the double run
  // on a hard load harmless. See cms/js-code-structure.md.

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function () { initWordSearch(); });
  } else {
    initWordSearch();
  }

  document.addEventListener("bd:after-nav", function (event) {
    initWordSearch(event.detail && event.detail.container);
  });
})();
