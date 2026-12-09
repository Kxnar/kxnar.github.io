# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Kenar Narayaka's personal website, hosted via GitHub Pages at `kxnar.github.io`. It is a static site styled as a **terminal emulator**: plain HTML, one stylesheet, two scripts — no build step, no bundler, no package manager, no framework, no dependencies.

## Development

There is no build/lint/test tooling. To preview:

```bash
python -m http.server 8000
```

Then visit `http://localhost:8000`. Opening `index.html` directly over `file://` also works and is worth checking — that constraint is why the scripts are plain `<script defer>` rather than ES modules (module loading is blocked by CORS on `file://`).

Since GitHub Pages serves these files as-is, verify changes by opening the page in a browser — there is no compilation step to catch mistakes.

Note when testing locally: `python -m http.server` sends no `Cache-Control`, so browsers apply heuristic caching and a just-edited `.js` may be served stale for a few seconds. Hard-reload, or wait a moment, before concluding a change didn't work.

## Structure

Single page, hash-routed. `index.html` holds all four sections; there is no per-page HTML any more.

- `index.html` — the whole site: terminal chrome plus `<section class="page">` blocks with ids `home`, `projects`, `academics`, `blog`.
- `about.html`, `projects.html`, `blog.html` — three-line redirect stubs pointing at `index.html#…`, kept so old inbound links still resolve.
- `style.css` — single stylesheet, theme-aware via CSS custom properties.
- `script.js` — the shell: router, typing engine, vim cursor, command line, theme, academics module list.
- `fractals.js` — ASCII fractal renderers and the carousel (`window.KX.fractals`).
- `cv.pdf`, `logo.jpeg` — static assets.

Both scripts attach to `window.KX`. Load `fractals.js` before `script.js`.

### Routing

`ROUTES` in `script.js` is the single source of truth for sections — id, path (`~/academics`), and label. It drives the tab bar, the `PS1` string, the window title, the vim statusline, and the `cd` command. Adding a section means adding a `<section class="page" id="…">` to `index.html` and an entry to `ROUTES`.

Navigation is `location.hash` → `hashchange` → `show(id)`, so browser back/forward and deep links work. When Home becomes visible, `show()` refreshes the fractal carousel so it can measure its frame.

### Typing engine

`typeIn(root, done)` reveals text as if typed. Each text node is split into a shown span plus a `visibility:hidden` remainder span, and characters move from one to the other — so every element occupies its final box from the first frame and **nothing reflows**. On completion each pair collapses back to a plain text node, leaving the DOM as it started.

- Elements carrying `data-type="char"` type character-by-character; everything else fills in on a frame budget so any section lands in ~500ms.
- `data-no-type` on an ancestor opts a subtree out entirely (used for the fractal frame and the eevee art). `<pre>` is always skipped.
- Sections type once per session; revisits are instant.
- Bails immediately under `prefers-reduced-motion: reduce` **and** when `document.hidden` — rAF is paused in a background tab, and a run started there would leave text stuck behind `visibility:hidden`.

Anywhere a CSS transition needs to start, force layout synchronously (`void el.offsetHeight`) rather than waiting on `requestAnimationFrame`; rAF never fires in a background tab and the element would stay parked.

### Vim cursor

A single fixed-position block (`#vim-cursor`) follows the pointer and snaps to the character under it, using `document.caretPositionFromPoint` (falling back to `caretRangeFromPoint`) and a one-character `Range` rect. Where there is no text it falls back to a monospace grid measured from a hidden probe. `mix-blend-mode: difference` inverts the glyph beneath, so it reads correctly in both themes with no per-theme colour. Hidden under `(hover: none)`/`(pointer: coarse)`.

### Command line

A real `<input>` at the bottom. Commands live in the `COMMANDS` map in `script.js`; argument completions in `ARG_HINTS`. History persists to `localStorage` (`kx-history`). `Esc` blurs the input into "normal mode", where `1`-`4` switch section, `i`/`:` return to the prompt, and arrows/`hjkl` drive the carousel — that split is why the carousel key handler bails when `e.target` is an `INPUT`.

The prompt, the `.term-log` it prints into and the `-- NORMAL --` indicator are all **hidden on touch** — there is no keyboard to drive them, and the indicator only ever changes on the input's focus/blur so it would sit frozen. That has to be `display: none` and not a visually-hidden box: `i`/`:` and the click-to-focus handler both call `input.focus()`, and a focusable-but-invisible input still raises the soft keyboard; under `display: none` the call is a silent no-op.

`initPrompt` and `initNormalMode` still bind on touch. `initNormalMode` translates `hjkl` into arrow keys for the carousel.

### Touch

There is **one** mobile gate: `matchMedia('(hover: none) and (pointer: coarse)')`, evaluated by the same **inline `<head>` script** that applies the theme, and recorded as an `is-touch` class on `<html>`. It has to be inline and in the head for the same reason the theme does — a deferred script runs after first paint, and the mobile layout would flash as the desktop one.

Everything mobile-specific keys off that class: CSS reads it directly (`.is-touch …`), JS reads it back as `KX.touch` rather than re-running `matchMedia`, so the two can never end up on different sides of the gate. `KX.touch` is sampled once at boot; nothing re-evaluates it, because a device does not grow a mouse mid-session.

The gate is deliberately **not** a width breakpoint — a narrow desktop window keeps the command line and the full terminal. The existing `@media (max-width: 680px)` block is a separate, genuinely width-driven concern and the two are not interchangeable.

Because no desktop browser can be talked into reporting a coarse pointer, `?touch` on the URL forces the class on and `?touch=0` forces it off. That is the only way to exercise the JS branches outside a real device (adding the class from the console is too late — `KX.touch` has already been read).

`.term-main` uses `min-height: 0` so it can shrink and scroll when `.term-body` stacks into a column. The mobile type scale is set inside `@media (max-width: 680px)`.

Copy that differs by device is written twice in the markup and switched by the `.desk-only` / `.touch-only` pair. Both variants stay in the DOM and **both are walked by the typing engine** — it skips `<pre>` and `[data-no-type]`, not `display: none` — which costs a little of the reveal budget and nothing else.

### Theming

Dark/light via a `data-theme` attribute on `<html>`. All colours are CSS custom properties in `:root` (dark) overridden under `[data-theme="light"]` — new colour usage must reference these variables, never hardcoded values, so both themes stay correct. The choice persists to `localStorage` and is applied by a small **inline script in `<head>`**; it has to stay inline and in the head to beat first paint.

The two themes are the two eeveelutions: dark is **umbreon** (black fur, the ring glow as phosphor teal), light is **espeon** — lilac fur for the surfaces, the deep ear/eye violet for text and chrome, the forehead gem for links. Light is drawn from the sprite, not derived from dark by inversion, which is what the previous warm-grey light mode was: `--text-dim` landed at `#888` on near-white (2.9:1) while carrying most of the secondary copy on the site, and that is what made it unreadable. Keep every light value at 4.5:1 or better against the surface it sits on — `--text-dim` in particular, since it is the second most-used token in the stylesheet.

The ASCII Eeveelution switches between Umbreon in dark mode and Espeon in light mode. Both variants live in the Blog markup, and `initEevee()` clones them into Home.

### ASCII fractal carousel

`fractals.js` exposes a `FRACTALS` array of `{ id, name, formula, render(el, cols, rows) }`. Adding one means writing a `render` and appending an entry — the carousel, the counter, the `fractal` command and the detail slider all pick it up automatically.

Swaps are deliberately **synchronous and instant** — no cross-fade, no hover preview of the next item. `cols`/`rows` are derived from the frame's measured size and the current font size using `CHAR_W`/`CHAR_H`; **`CHAR_H` must match `#frac-art`'s `line-height` in `style.css`** or the art won't fill its box.

The detail slider is hidden on touch (a 10px thumb is not a target), so `init()` picks a coarser value for it there instead — nothing else reads the slider, `paint()` just takes `detail.value` as it finds it. Note `paint()` floors the render at 18 rows whatever the frame height, which is why `#frac-art` gets a taller box under `.is-touch`: at the coarser detail those 18 rows no longer fit in 170px.

### Academics

`MODULES` in `script.js` drives the module list, grouped by term. The institution and activities list live in `index.html`.
