# Science Playground: notes for Claude

Read README.md first: pages, shared scripts, how to run. This file adds only what isn't there.

## Audience

Children of about 8 to 12, all using the SAME page, in three layers:

1. **Play:** one question, one main button, a visible surprise. Usable with almost no reading.
2. **"Try this!":** guess first, then test.
3. **"For older scientists"** (a closed `<details>`): formulas and limits.

This is the target for new work. Some older pages have more controls and don't ask for a guess.
Don't redesign them unless asked.

## Workflow

1. Read the code, show a plan, and wait for the user's OK before building.
2. Have Sonnet subagents write the code. Point them to this file and to a similar page.
3. Review and test their work yourself; their report is not proof.

Quality matters more than tokens.

- Never commit or push unless asked. An OK for one commit doesn't cover the next.
- The repo and its history are public: nothing personal in code, texts, examples or commit messages.
- Never imply where the user lives: "View from the southern hemisphere", not "I live in…".
- Nothing personal is saved or sent. The solar-system birthday is never stored; camera video never
  leaves the device.

## Every page

- English by default, plus French ("tu") and Dutch ("je"). Metric units, DD/MM/YYYY.
- Shared header and footer, "Next experiment" links, Space for the main action.
- Works on phone and tablet, by touch, in light and dark mode. No dependencies.
- **Honest science:** say on the page what is simplified, in the footer or "For older scientists".

## Adding a page: what to connect

- `<body data-sim="id">`, matching an entry in `SIMS` in `assets/js/site.js` (title, blurb, `next`).
  Without it there are no "Next experiment" links and the breadcrumb isn't translated.
- French and Dutch for that title and blurb go in `site.js`, not in the page's `i18n.js`.
- Add the new id to the `next` list of related pages, or nothing links to it except the home page.
- Home card in `index.html`, with an SVG drawing; its texts go in the root `i18n.js`.
- Planet facts come from `bodies.js`. Never copy those numbers into a page.
- Script order: shared scripts, the page's `i18n.js`, then the page's own scripts.

## Translation traps

- In JS the English text IS the key: `Site.t('Full Moon')`. Changing it silently breaks French and
  Dutch, which fall back to English. Change the key in both languages too.
- `data-i18n` replaces innerHTML. Don't put it on an element holding live values or listeners.
- Switching language reloads the page, so unsaved state is lost.
- Use `Site.num`, `Site.pct` and `Site.date`, never `toFixed` or hand-made dates.
- Big numbers differ: English billion = milliard / miljard; quintillion = trillion / triljoen.
- French uses a non-breaking space before ! ? : ; and inside « ».
- To find leftovers, compare the French and Dutch key sets, then look for English words on each page
  in every mode and message, not only on the first screen.

## Code habits and traps

- Plain scripts, each in a function with `'use strict'`; no modules. Shared files expose one global
  (`Site`, `BODIES`, `Sphere`, `LAND`).
- Keep difficult logic in files without any drawing (like `cube.js`), so it can be tested alone.
- Storage goes through `Site.prefs` (kept in the browser) or `Site.session` (this tab only; it carries
  the explored date between pages).
- Canvas: scale by `devicePixelRatio` and redraw from a `ResizeObserver`.
- `.stage canvas` sets the aspect ratio and beats a single class, which once squashed the camera view.
  Override it with `.stage canvas.my-class`.
- A canvas you drag on needs `touch-action: none`, but a child must still be able to scroll the page.
- Use the CSS variables in `style.css`, or dark mode breaks.
- Slow work (over about 0.1 s): show "Thinking…" first, then compute in a `setTimeout`.

## Testing

- Node is not installed. Test pure logic with `osascript -l JavaScript` (put `const window = this;`
  before the script) or in the browser.
- Preview server: "site" in `.claude/launch.json`, port 8000. `.claude/` is git-ignored.
- After editing JS or CSS, run `python3 tools/stamp.py` before reloading, or you may test old code.
- `.claude/scangen.js` makes fake photos to test the cube scanner. Rerun it for every puzzle after any
  change to `scan.js`. Good results there don't prove that a real camera works: say so.
- Remove test files from `sims/` when finished.

## Definition of done

- [ ] Physics checked against known values, with the numbers in your report
- [ ] English, French and Dutch checked in a browser, at desktop and phone width (375 px)
- [ ] Main button, Space and touch all work; no sideways scrolling on a phone
- [ ] No console errors
- [ ] Home card, `site.js` and README updated
- [ ] `python3 tools/stamp.py` run last, after the final edit
- [ ] Report says what was not tested
