---
name: By Default
description: 'Neutral engine defaults for the By Default design system. Brand values arrive through each project''s theme.css, loaded after the framework CSS.'
colors:
  text-primary: '#1f1f1f'
  text-secondary: '#474747'
  text-faded: '#00000099'
  text-accent: '#2563EB'
  text-inverted: '#fafafa'
  background-primary: '#ffffff'
  background-secondary: '#e5e5e5'
  background-faded: '#0000000d'
  border-primary: '#1f1f1f'
  border-secondary: '#a3a3a3'
  border-faded: '#00000026'
  status-info: '#1E3A8A'
  status-success: '#155F31'
  status-warning: '#78350F'
  status-danger: '#991B1B'
typography:
  display-xl:
    fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: '3.5rem'
    fontWeight: 400
    lineHeight: 1
    letterSpacing: '-0.04em'
  display-l:
    fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: '3rem'
    fontWeight: 400
    lineHeight: 1.1
    letterSpacing: '-0.04em'
  display-m:
    fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: '2.5rem'
    fontWeight: 400
    lineHeight: 1.15
    letterSpacing: '-0.04em'
  heading-h1:
    fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: '2.25rem'
    fontWeight: 400
    lineHeight: 1.2
    letterSpacing: '-0.03em'
  heading-h2:
    fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: '1.75rem'
    fontWeight: 400
    lineHeight: 1.2
    letterSpacing: '-0.03em'
  heading-h3:
    fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: '1.5rem'
    fontWeight: 400
    lineHeight: 1.2
    letterSpacing: '-0.03em'
  heading-h4:
    fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: '1.25rem'
    fontWeight: 400
    lineHeight: 1.4
    letterSpacing: '-0.03em'
  heading-h5:
    fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: '1.125rem'
    fontWeight: 600
    lineHeight: 1.4
    letterSpacing: '0em'
  heading-h6:
    fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: '1rem'
    fontWeight: 600
    lineHeight: 1.4
    letterSpacing: '0em'
  body-2xl:
    fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: '1.75rem'
    fontWeight: 400
    lineHeight: 1.2
    letterSpacing: '0em'
  body-xl:
    fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: '1.5rem'
    fontWeight: 300
    lineHeight: 1.2
    letterSpacing: '0em'
  body-l:
    fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: '1.25rem'
    fontWeight: 400
    lineHeight: 1.4
    letterSpacing: '0em'
  body-m:
    fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: '1rem'
    fontWeight: 400
    lineHeight: 1.6
    letterSpacing: '0em'
  body-s:
    fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: '0.875rem'
    fontWeight: 400
    lineHeight: 1.6
    letterSpacing: '0em'
  body-2xs:
    fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: '0.75rem'
    fontWeight: 400
    lineHeight: 1.6
    letterSpacing: '0em'
  eyebrow:
    fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: '0.75rem'
    fontWeight: 500
    lineHeight: 1
    letterSpacing: '0.06em'
  label:
    fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: '1rem'
    fontWeight: 500
    lineHeight: 1.2
    letterSpacing: '0em'
spacing:
  none: 0
  2xs: '0.125rem'
  xs: '0.25rem'
  s: '0.5rem'
  m: '0.75rem'
  l: '1rem'
  xl: '1.5rem'
  2xl: '2rem'
  3xl: '2.5rem'
  4xl: '3rem'
  5xl: '3.5rem'
  6xl: '4rem'
  7xl: '4.5rem'
  8xl: '5rem'
  9xl: '5.5rem'
  10xl: '6rem'
  11xl: '6.5rem'
  12xl: '7rem'
  13xl: '7.5rem'
  14xl: '10rem'
rounded:
  none: '0px'
  2xs: '2px'
  xs: '4px'
  s: '8px'
  m: '12px'
  l: '16px'
  xl: '24px'
  2xl: '32px'
  3xl: '40px'
  4xl: '48px'
  5xl: '56px'
  6xl: '64px'
  full: '999px'
  control: '0px'
  surface: '0px'
  detail: '0px'
---
<!-- @bydefaultstudio/design-system v9.0.0 -->

# By Default Design System

## Overview

This design system is a neutral engine: one framework CSS file (`design-system.css`) plus an icon sprite (`icons.svg`), shipping working defaults on real token names. Brand identity does not live in the engine. Each project loads its own `theme.css` after the framework and overrides the brand primitives there (typefaces, palette); the semantic token layer resolves through those primitives, so a theme never restates component CSS. The token values in this file's front matter are the neutral engine defaults, not a brand. Expect the project's `theme.css` to repaint them, and never edit brand values into the engine file: they are lost on the next upgrade.

Write HTML and CSS against the system's classes and tokens, never against raw values. A page written correctly needs no new CSS at all. Only write new CSS when the system genuinely cannot express the requirement.

React products get the same contracts as components: the package's `./react` export ships thin `'use client'` adapters (`<Dialog>`, `<Sheet>`, `<Tabs>`, `<SegmentedControl>`, `<Dropdown>`, `showToast()`, `<Rating>`, `<CellInput>`) that render the documented markup exactly and bridge the component modules' events to props. Render markup by hand only where no adapter exists, and keep it byte-identical to the documented contract.

## Colors

Colour tokens come in two layers: primitives (`--neutral-800`, `--green`, `--off-white`) and semantics (`--text-primary`, `--background-faded`, `--border-faded`). Only the semantic layer is API. Use `var(--text-primary)`, never `var(--neutral-800)`. If a primitive seems like the only way to get a colour, the semantic layer is missing a token; stop and flag it rather than reaching past it.

The semantic roles:

- **Text**: `--text-primary` ({colors.text-primary}) for headings and body, `--text-secondary` ({colors.text-secondary}) for supporting copy, `--text-faded` ({colors.text-faded}) for meta text (held at WCAG AA contrast), `--text-accent` ({colors.text-accent}) and its alias `--text-link` for links and accents, `--text-inverted` ({colors.text-inverted}) on dark fills.
- **Backgrounds**: `--background-primary` ({colors.background-primary}) is the page, `--background-secondary` ({colors.background-secondary}) for panels, `--background-faded` ({colors.background-faded}) for subtle fills and hover states.
- **Borders**: `--border-primary` ({colors.border-primary}), `--border-secondary` ({colors.border-secondary}) and `--border-faded` ({colors.border-faded}), in falling emphasis. Hairline dividers use `--border-faded`.
- **Status**: `--status-info` ({colors.status-info}), `--status-success` ({colors.status-success}), `--status-warning` ({colors.status-warning}), `--status-danger` ({colors.status-danger}), each with a `-bg` pair for filled treatments.

The dark mode contract: light is the default, always. Dark mode is opt-in by setting `data-theme="dark"` on a container (usually `<html>`, but any wrapper scopes it). The attribute is three-state on `<html>`: unset follows the OS preference via the `prefers-color-scheme` fallback, `"light"` and `"dark"` are explicit choices that defeat it — so a theme toggle always sets a value and never removes the attribute (removal would lock OS-dark visitors out of light mode). Every semantic token re-resolves through the cascade, so components never carry their own dark CSS. This is exactly why values must never be hardcoded: the system holds two colour value sets, and writing either one into a rule (`#1a1a1a` or `#ffffff`) breaks the other theme. Always `background: var(--background-primary)`; never a hex value. If a design screenshot looks dark, ask which theme is intended; do not infer it.

## Typography

Type has two layers. The `--font-*` scale is sizes with no meaning; the styles above it are the roles a page is written in, each carrying its own size, weight, leading and tracking tokens. Consuming code reads a style, never the raw scale. A style's code name is its Figma style path lower-cased and hyphen-joined: Display/XL is `--display-xl-*` and `.display-xl`.

- **Display** (`--display-xl-*`, `--display-l-*`, `--display-m-*`; `.display-xl`, `.display-l`, `.display-m`): a page's opening moment, larger than any heading, applied by class on whichever element the outline needs.
- **Heading** (`--heading-h1-*` to `--heading-h6-*`, in `--heading-family`): read by `h1` to `h6` with no class. The scale tops out at about twice body.
- **Body** (`--body-2xl-*` down to `--body-2xs-*`; `.body-2xl`, `.body-xl`, `.body-l`, `.body-m`, `.body-s`, `.body-2xs`): running text and the sizes around it. `body` sets Body/M. A weight version is the class plus a weight utility.
- **Eyebrow** (`--eyebrow-*`, `.eyebrow`): small capitals above a heading, and meta rows. Letter-spaced, uppercase.
- **Label** (`--label-*`, `label` and `.label`): the name of a field or a group, and nothing else. Sentence case, no tracking.

Sizes are stepped rem values, never viewport-relative, so browser zoom and user font-size preferences keep working (WCAG 1.4.4). Display, H1 to H3, Body/2XL and Body/XL step down once, below 960px, inside the engine; there is no other breakpoint, and you never write your own breakpoint typography. Body copy holds {typography.body-m.fontSize} at every width.

Font families are role slots, not faces: `--font-primary` carries the interface, `--font-secondary` the second voice (drop caps), `--font-editorial` the face blockquotes read (the secondary one unless a brand sets it apart), `--font-code` monospace contexts. The engine ships neutral system stacks in these slots; the brand's licensed faces arrive through `theme.css`. Reference the slots, never a family name. Two of the slots, `--font-placeholder` and `--font-scribble`, are for greeking a work-in-progress layout; the engine resolves them to the primary face, and a theme that wants the effect supplies a redaction face the same way it supplies any other. Greeked text is still read aloud by a screen reader.

Text measure is capped with line-length tokens (`--line-length-body`, 55ch, and `--line-length-headline`, 22ch) rather than pixel widths.

## Layout

Every page section follows one hierarchy. Skipping a level is a bug:

```
section > .padding-global > .container-* > .block
```

- `<section>` owns macro vertical spacing via `.top-*` / `.bottom-*` classes.
- `.padding-global` owns horizontal padding. Never put padding on the section or the container.
- `.container-*` (`xs` to `xl`) owns width and centring. Nothing else.
- `.block` owns internal spacing via `.gap-*`, which maps to the spacing scale. Never put margins on its children.

The canonical skeleton:

```html
<section class="top-large bottom-large">
  <div class="padding-global">
    <div class="container-m">
      <div class="block gap-m">
        <h2>Heading</h2>
        <p>Body text</p>
      </div>
    </div>
  </div>
</section>
```

All spacing comes from the token scale in the front matter ({spacing.s}, {spacing.l}, {spacing.xl} and so on), consumed through the `.gap-*`, `.padding-*`, `.top-*` and `.bottom-*` utilities. No margins inside blocks, no spacer divs, no ad-hoc pixel gaps.

The complete utility vocabulary, generated from the CSS. These are the only legal names. The families deliberately use different suffix conventions (`.top-large` but `.gap-l`), so never guess a name that is not in these lists:

- **Block gaps**: `.gap-none`, `.gap-xs`, `.gap-s`, `.gap-m`, `.gap-l`, `.gap-xl`, `.gap-2xl`, `.gap-3xl`
- **Section spacing (top)**: `.top-xsmall`, `.top-small`, `.top-medium`, `.top-large`, `.top-xl`
- **Section spacing (bottom)**: `.bottom-xsmall`, `.bottom-small`, `.bottom-medium`, `.bottom-large`, `.bottom-xl`
- **Padding**: `.padding-global`, `.padding-s`, `.padding-m`, `.padding-l`, `.padding-xl`, `.padding-2xl`, `.padding-3xl`, `.padding-section`
- **Containers**: `.container-xs`, `.container-s`, `.container-m`, `.container-l`, `.container-xl`
- **Max-widths**: `.max-width-xs`, `.max-width-s`, `.max-width-m`, `.max-width-l`, `.max-width-xl`, `.max-width-full`
- **Display styles**: `.display-xl`, `.display-l`, `.display-m`
- **Body styles**: `.body-2xl`, `.body-xl`, `.body-l`, `.body-m`, `.body-s`, `.body-2xs`
- **Borders**: `.border`, `.border-top`, `.border-bottom`, `.border-left`, `.border-right`, `.border-s`, `.border-m`, `.border-l`, `.border-solid`, `.border-dashed`, `.border-dotted`, `.border-primary`, `.border-secondary`, `.border-faded`

Two token families sit beside the scale and are not distances:

- `--target-min` (44px) is the minimum hit area for standalone pointer
  targets (WCAG 2.5.5). Apply as `min-width` / `min-height` on small
  controls; never re-point it per theme. Controls inside a `.bar` are the
  documented exception and hold `--bar-control-height` instead.
- `--safe-area-top` / `--safe-area-right` / `--safe-area-bottom` /
  `--safe-area-left` wrap `env(safe-area-inset-*, 0px)` for installed-PWA
  surfaces. Compose with spacing tokens
  (`padding-bottom: calc(var(--space-m) + var(--safe-area-bottom))`); they
  resolve to zero except under `viewport-fit=cover`.

## Shapes

Corner radius is a scale from `--radius-none` ({rounded.none}) and `--radius-2xs` ({rounded.2xs}) through `--radius-6xl` ({rounded.6xl}), plus `--radius-full` ({rounded.full}) for a capsule or circle. Components never read a step: they read one of three roles, `--radius-control` ({rounded.control}) for things you operate, `--radius-surface` ({rounded.surface}) for things that contain, `--radius-detail` ({rounded.detail}) for small finishing corners — each the step multiplied by `--radius-scale`, so one value on `:root` squares or rounds every stylistic corner at once. The engine ships `--radius-scale: 0`, every stylistic corner square; a brand sets `1` on `:root` in its `theme.css` for the designed rounding. Geometric shapes (`--radius-full`, `50%`) never follow it. Never hardcode a radius.

## Components

Use existing components and utilities first: `.button`, `.card`, `.callout`, `.badge`, `.table`, the disclosure/accordion, tabs, dialog, dropdown, form controls, and `.app-nav` for an app shell's primary navigation. New CSS is the last resort, only when the system cannot express the requirement.

Conventions shared by every component:

- Base class is `.component-name`. Variation rides on `data-*` attributes (`data-variant`, `data-size`, `data-color`), state on shared `.is-*` classes (`.is-active`, `.is-open`, `.is-selected`, `.is-disabled`, `.is-loading`, `.is-error`). Never invent a new naming pattern.
- The bare `<button>` element is a minimal reset only. Styled buttons always take `class="button"`.
- Tables take `class="table"` inside a `<div class="table-scroll">` wrapper (horizontal overflow on small screens). Modifiers compose on the table element: `.table-full`, `.table-hover`, `.table-header-filled`.
- `<button>` for actions, `<a href>` for navigation. Never the reverse, never `<div onclick>`. Icon-only buttons need an `aria-label`.
- Icons come from the shipped sprite only, always inside the wrapper. Never a bare `<svg>`, never an external icon library. Valid `data-icon` names are the `<symbol>` ids in the shipped `icons.svg`; list them from that file rather than guessing:

```html
<span class="svg-icn" data-icon="arrow-right">
  <svg fill="none" width="100%" height="100%" aria-hidden="true">
    <use href="/assets/icons/icons.svg#arrow-right"></use>
  </svg>
</span>
```

- Motion reads the semantic motion tokens (`--motion-*`), which compose the easing and duration primitives (`--ease-out`, `--duration-s`). Never hardcode a duration or easing in a transition or animation.

Button variation accepts only these values, generated from the CSS; omitting an attribute gives the default solid button:

- `data-variant`: `outline` | `faded` | `outline-faded` | `transparent` | `text`
- `data-size`: `small` | `xsmall`
- `data-icon-only` (boolean flag)
- `data-full-width` (boolean flag)
- `data-color`: `danger` | `red` | `success` | `green` | `accent`
- `data-tooltip`: free text (the value is displayed)

The semantic motion token set:

`--motion-page-open-duration`, `--motion-page-open-easing`, `--motion-page-close-duration`, `--motion-page-close-easing`, `--motion-page-swap-duration`, `--motion-page-swap-easing`, `--motion-page-fade-duration`, `--motion-page-fade-easing`, `--motion-page-reduced-duration`, `--motion-page-reduced-easing`, `--motion-page-content-offset`, `--motion-page-intro-duration`, `--motion-page-intro-easing`, `--motion-element-enter-duration`, `--motion-element-enter-easing`, `--motion-element-reveal-start`, `--motion-element-enter-distance`, `--motion-element-text-distance`, `--motion-element-scale-from`, `--motion-element-blur-from`, `--motion-element-sweep-colors`, `--motion-element-sweep-duration`, `--motion-element-sweep-color-duration`, `--motion-element-sweep-blur-from`, `--motion-element-exit-duration`, `--motion-element-exit-easing`, `--motion-element-fade-easing`, `--motion-element-stagger-duration`, `--motion-feedback-hover-duration`, `--motion-feedback-hover-easing`, `--motion-feedback-press-duration`, `--motion-feedback-press-easing`, `--motion-feedback-change-duration`, `--motion-feedback-change-easing`, `--motion-feedback-travel-duration`, `--motion-feedback-travel-easing`, `--motion-surface-toggle-duration`, `--motion-surface-toggle-easing`, `--motion-surface-open-duration`, `--motion-surface-open-easing`, `--motion-surface-close-duration`, `--motion-surface-close-easing`, `--motion-surface-reduced-duration`, `--motion-loading-delay`, `--motion-loading-pulse-duration`, `--motion-loading-spin-duration`, `--motion-loading-spin-easing`

## Do's and Don'ts

Do:

- Follow the layout hierarchy on every section, top to bottom.
- Use semantic tokens for every visual value: colour, spacing, type, borders, radii, motion.
- Reach for an existing component or utility before writing CSS.
- Keep brand values in `theme.css`; treat the engine CSS as read-only.

Don't:

- Apply dark mode by default, or infer a theme from a screenshot.
- Hardcode hex, pixel, duration or font values that should come from tokens.
- Use primitive colour tokens (`--green`, `--neutral-800`, `--off-white`) in page or component code.
- Use inline styles.
- Use external icon libraries (Font Awesome, Material, Heroicons); brand sprite icons only.
- Add margins inside blocks, spacing on containers or sections, or spacer divs.
- Invent class naming patterns or write component-level dark mode CSS.

---

The values above are the engine's neutral defaults; the loaded `theme.css` defines the real brand. The full component-by-component reference, including every token table, component doc and utility class, ships with this package as `llms-full.txt` in the same `dist/` folder as this file, and it matches the installed version exactly. Read it whenever you need detail beyond these rules; this file is the persistent contract. The reference for the latest release also lives at https://bydefault.design/llms-full.txt. For a human review, `styleguide.html` in the same folder renders every primitive in a browser; a `theme.css` placed beside it previews the brand.
