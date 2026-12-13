# Web

`apps/web` is an Effect UI app, rendered on a Cloudflare Worker and hydrated in the browser.

## What the server renders (`catalog.ts`, `app.ts`)

- The server never opens an index. It renders only the unfiltered first page of jobs or companies, which the sync wrote as JSON.
- The app's `live` flag turns on once the page runs in a browser, when saved and hidden jobs become known. Until then a query that is not the unfiltered first page is not asked (`answerable`) and the page shows its loading state.
- In the browser each index is downloaded once and every query answered locally. A failed download is not kept, so the next search asks again. `index.bin` is not preloaded: a 2 MB preload shares the first round trips with the HTML, CSS and fonts, and PageSpeed's mobile LCP went from 1.2 s to 11.6 s.
- The snapshot changes only on deploy, so queries stay fresh for an hour.
- A job's page reads two shards, its own and its company's, which holds the investors and newest jobs: one more small parallel fetch instead of copying them into every job.

## When the script runs (`entry.client.ts`, `hydrate.ts`, `vite.config.ts`)

- The page is whole and its links work before any script runs, so the app waits for the visitor. `entry.client.ts` is under 1 KB: at idle it adds a `prefetch` for the app's chunk, and the first click, key, pointer or touch runs it and hydrates.
- Running the chunk at idle cost 35 to 50 ms of Total Blocking Time: evaluating Effect and the app is a 120 to 150 ms task on PageSpeed's mobile CPU and hydrating another 135 ms. A `modulepreload` compiled the chunk on the main thread (190 ms); a `prefetch` only fills the HTTP cache.
- Focus is not a sign of the visitor: the jobs search box has `autofocus`, so a `focusin` trigger hydrated during Lighthouse's run.
- A prerendered page keeps its hydration state (Models and query results) in a file beside it (`pages/index.json`), named by the state script's `data-src` and prefetched with the chunk. Inline it was 6.3 KB of 15.9 KB brotli, a second copy of rows the page draws; without it `/` fits the first round trip and FCP fell from 904 to 776 ms, LCP from 1204 to 1076 ms locally. Pages the Worker renders keep their state inline.
- A URL with a search string hydrates at once, since the server renders only the unfiltered first page.
- Effect UI keeps what is typed before it adopts the page but drops clicks. The loader remembers the last click on a button only script can answer (not a link, a submit or a `popovertarget`) and replays it once `hydrateEffect`'s `adopted` completes, so a first tap on Save saves.
- `vite.config.ts` gives the loader `virtual:app`: the chunk's hashed URL (`hydrate.ts` emitted as a chunk, `import.meta.ROLLUP_FILE_URL_<ref>`) and a `load` that imports it. Importing the URL, not the module, keeps Vite's 1.5 KB preload helper out of the loader. The chunk needs `preserveSignature: "exports-only"`, or Rolldown drops `hydrate` and builds a chunk 40 KB smaller and dead.
- Saved and hidden jobs are applied once the visitor reaches for the page: a pointer moving or a finger starting a scroll.

## Where the snapshot is read from (`data.ts`, `entry.server.ts`, `worker.ts`)

- In the browser paths are relative; on the server a page reads from its request's origin.
- A download is judged by whether it decodes, not its status: an error page is never the gzip or JSON asked for.
- In production the Worker hands the handler the assets binding's `fetch`, which answers any hostname; only the path matters.
- The Vite plugin builds the handler from `entry.server.ts` with the built `index.html` as its template. `vite build` imports that entry in Node, so it must not need anything only a Worker has.

## The visitor's saved and hidden jobs (`prefs.ts`)

Job keys in `localStorage` that never leave the browser; if storage is blocked the site just forgets.

Hiding a job stores it at once but leaves its row as a line offering Undo, with focus on it, since one mis-click used to cost the row. The jobs page keeps the keys hidden at the current address out of the search's `hide`, so no row moves until the address changes. The app counts address changes (`visit`) and the list holds only for the count it was made at: a filter, page, link or Back ends it, and Back to the same address does not bring the line back.

## Lists (`routes.ts`, `ui/`, `features/jobs/page.ts`)

- Every filter is a short string in the URL; multi-selects are comma lists.
- Numbers use a fixed locale so server and browser output match.
- Filter menus are native popovers (`popover="auto"` opened by a `popovertarget` button), so the browser closes them on Escape, an outside click or another opening, without script. The view sets no `popoverOpen`, leaving the open state to the browser.
- A click that dismisses a popover still lands on what is under it, a list of links, so while a menu is open the results take no pointer events.
- Salary and Date posted are sliders from Any to the narrowest stop; each stop passed is a new search, since search is local.
- A menu is a component (`ui/menu.ts`) with its own folds, filter text and focus; a page hears only the new pick. Location and Investor have a filter box, since their choices are too many to scan. It lists choices with a word the text starts (`lon` finds London and Long Beach, not Barcelona), flat, with the parent's name where two share one; Enter ticks the first. The box takes focus on open only where the pointer is fine (`onMediaQuery`), since on a phone it would raise the keyboard over the list. Arrow keys, Home and End move through choices; Down on the closed button enters.
- The location menu folds: only what is under an open row is drawn (4 rows closed, 123 open). Opening the menu opens exactly the part-ticked rows, so every pick is in view. Ticking a region or country shows everything under it ticked; unticking one of those unticks its parents and keeps its siblings; ticking the last unticked child ticks the parent. A part-ticked row shows a minus box, `aria-checked="mixed"`. The URL keeps the fewest picks that say the same thing.
- `/` focuses a list page's search box and Escape empties it, both in `SearchField`.
- The count of what the filters leave is the first thing in the results, a `.summary` line that is also the live status, so changes, failures and empty answers are announced where the list would be. The search placeholder vanishes on the first keystroke, just when the count starts to change. The same line holds the sort, Saved, Show hidden and Clear, which the filter row has no room for at 1024px.
- The jobs filters sit behind the button at the end of the search box, open at load when the URL holds a filter. A closed row keeps its space, so opening it moves nothing.
- An Investor choice cycles include, exclude, clear; `inv` keeps an excluded firm as `-<slug>`. A company backed by any excluded firm is left out, even if an included firm backs it. Exclusion filters every row, so counts already leave those companies out, and an excluded firm shows no count. Only Investor cycles: no one asked to exclude a status or function, and excluding a country would raise what happens to its cities.
- Function, Level, Workplace, Status and Investor show how many jobs each choice would leave with every other filter on, counted in the search's one pass. Status lists only statuses that would leave a job, or are ticked: no hiring company is inactive.
- A company page links to the jobs list narrowed to it (`company=`), where the company is a chip that one press removes. The chip takes its name from the company's shard: the search names a company only while one of its jobs matches. The company page lists its newest 50 and has no search.
- Saved and Hiring now are toggle chips. Saved shows once a job is saved, or while it is on, so it can be turned off after the last unsave.
- How many rows of a company are open lives in the page's model, not the URL: a shared link shows each company folded to three jobs.
- A keystroke reaches the page in 5 to 11 ms with the index loaded (dev build, 73,866 jobs), so the list is rendered whole on every change without memoising.

## The design system (`styles.css`, `ui/`)

- `ui/tokens.css` holds colours, type sizes and spacing steps; `base.css` the page furniture; `controls.css` and `lists.css` the components, loaded in cascade layers in that order so a later file wins without specificity tricks. A measurement only one component has stays in its rule. The views emitting those classes are `controls.ts`, `lists.ts` and `page.ts`.
- The stylesheet (about 4.6 KB gzip) is inlined into each page's `<style>` by `inlineCss` in `vite.config.ts`, and no file is emitted: as a `<link>` it was the only render-blocking request, fetched behind the module script.
- The site is light only: the blue band has no dark counterpart, so `color-scheme` is `light`.
- The header and a page's band are two elements painted the same blue. The header's height is fractional (55.48px at 1024px), so both edges antialias against white; the header overlaps the band by `--seam` so no light line shows.
- A page renders its own `<main>`: a blue `.band`, then a `.body`. Jobs, Companies and Investors draw the band with `Band`: a `.headline` and one `.line`, so the blue is one height on all three. The line never wraps; the jobs filters scroll sideways (wrapped, they took three lines at 375px). An edge with more beyond it fades, driven by the row's scroll (`animation-timeline: scroll(self inline)`); without scroll timelines there is no fade. The filter button overhangs the headline, which is shorter than the button on a phone. The list pages share `Results`, which draws the summary and holds the list while a newer answer is on its way.
- IBM Plex Serif is served from `ui/fonts/`: @fontsource/ibm-plex-serif 5.3.0's latin files without hinting or unused features, about 13 KB a file against 20 KB. Cut with fontTools 4.64: `python3 -m fontTools.subset <file> --unicodes='*' --layout-features='kern,liga,ccmp,mark,mkmk' --no-hinting --desubroutinize --flavor=woff2`. Chrome draws unhinted outlines well everywhere, and the two preloaded faces fell from 40 KB to 26 KB, 150 ms off Lighthouse's mobile LCP.
- Until Plex arrives text is drawn in Georgia, or Times New Roman or Liberation Serif where there is none (Linux, where PageSpeed runs), sized to Plex by `size-adjust` and ascent and descent overrides (`Plex Georgia`, `Plex Times` in `base.css`), one per weight since Plex 500 is 2% wider than 400. Sizes come from advance widths weighted by English letter frequency; adjusted Georgia sets the first page's titles within 0.8% of Plex (raw: 7% narrower). Android falls back to `serif`. 400 and 500 are preloaded, being above the fold everywhere; 600 and italic load only when a description asks. Bold is 600, not 500: the only italic face is 400, and a browser thickens a face only at 600 or more, so at 500 bold italic drew as plain italic.
- The latin subset has no arrows or stars, and a missing glyph comes from a foreign-looking fallback. Icons are Lucide's, imported by name (about 1 KB gzip). `IconSprite` writes each once per page as a `<symbol>` and `Icon` draws it with `<use>`; inline, the first jobs page carried 240 copies, 74 KB of its 227 KB.
- A menu choice with a `domain` draws its logo (the Investor menus); the images are lazy, so none loads until the menu opens.
- Logos come from Google's favicon service (`www.google.com/s2/favicons`), which answers 404 for a domain without an icon, so every logo has a paper background. They load at low priority: at High they went out beside the fonts over two new connections, and Lighthouse counts the gstatic redirect toward LCP (about 450 ms on mobile). Serving them ourselves was weighed in December 2026 and left: 13,800 more files against the Free plan's 20,000 per version, and PageSpeed already puts LCP at FCP. A domain that publishes no icon (conviction.com) gets a 128px WebP in `ui/logos/`, cut from its homepage's logo.
- Rows are laid out in full. `content-visibility: auto` laid on-screen rows out at their 56px placeholder first, and on a phone a job row is 70 to 94px, so the first frame shifted (CLS 0.017 every mobile run); without it the first page's style and layout were also faster (54 against 70 to 91 ms).
- A job row gives its title twice the width of its location. Below 72rem it becomes two lines with the title whole: on one line at 1024px the title had 158px and 73 of 75 were cut.
- A row's title link covers the row; Save and Hide sit above it, hidden until hover or focus and only on devices that hover. A saved job keeps its mark.
- An icon button is named by its `aria-label`, which inside a `.tips` group is its CSS tooltip. A group arms after 400 ms of hover by a registered `--tip` property whose transition is only a delay, so the next icon's tooltip shows at once. A row's tooltip sits beside its icon.
- A menu's panel hangs from its button by CSS anchor positioning and flips when it would leave the window. On a phone it spans the window between the gutters, since a 14em panel fits beside neither edge of a central button. Without anchor positioning it sits under its button in the document.

## Moving between pages (`app.ts`, `ui/base.css`)

- The router catches link clicks, so after hydration no page load happens and no cross-document view transition fires. A route change whose path differs runs a same-document view transition; a search-string change (filters, keystrokes) does not animate.
- `@view-transition { navigation: auto }` covers real loads (a click before the script ran, a reload), only without reduced motion; Effect UI already skips its own transition then.
- The header has its own `view-transition-name`, so it stays still while the page fades and rises in. The band has one too, its group painted blue: faded with the root, the old and new bands were near 10% and 70% opaque 70 ms in, a pale flash; now only its words fade.

## Deployment (`alchemy.run.ts`)

- `htmlHandling: "none"`, so `/` reaches the Worker instead of `index.html`.
- `memo: false`, because the snapshot is gitignored and the default input hash would miss it.
- Cloudflare serves files from `dist/client` and sends everything else to the Worker.
- `/`, `/companies` and `/investors` are rendered at deploy (`prerender.ts`, run by `pnpm build:deploy` after `vite build`) into `dist/client/pages/`, and the Worker answers a GET with no search string from that file: 105 to 120 ms to first byte against 170 to 360 ms rendered, for the same page, since the snapshot changes only on deploy. A missing file falls back to rendering, so a deploy without `pages/` still serves. `pnpm gate` builds without prerendering; the prerender needs the snapshot in `dist/client/data` and fails when a page renders its load error (`role="alert"`).
