# Web

`apps/web` is an Effect UI app, rendered on a Cloudflare Worker and hydrated in the browser.

## What the server renders (`catalog.ts`, `app.ts`)

- The server never opens an index. It renders only the unfiltered first page of jobs or companies, which the sync already worked out and wrote as JSON.
- The app's `live` flag turns on once the page runs in a browser, which is also when the visitor's saved and hidden jobs become known. Until then a query that is not the unfiltered first page is not asked at all (`answerable`), and the page shows its loading state.
- In the browser each index is downloaded once and every query is answered locally. A download that failed is not kept, so the next search asks again. The page does not preload `index.bin`: a 2 MB preload in the head shares the first round trips with the HTML, CSS and fonts, and PageSpeed's mobile run counted all of it toward the first paint (LCP 1.2 s became 11.6 s once nothing else hid it).
- The snapshot only changes when the site is redeployed, which is why queries stay fresh for an hour.
- A job's page reads two shards: the job's own and its company's, which already holds the company's investors and newest jobs. That is one more small fetch per job page, made alongside the first, instead of copying each company's investors and jobs into every one of its job details.

## When the script runs (`entry.client.ts`, `hydrate.ts`, `vite.config.ts`)

- The page is whole and its links work before any script runs, so the app's script waits for the visitor. `entry.client.ts` is under 1 KB: once the browser is idle it adds a `prefetch` for the app's chunk, and the first click, key, pointer or touch runs it and hydrates.
- Running the chunk at idle was not enough. Evaluating Effect and the app is one 120 to 150 ms task on PageSpeed's mobile CPU, and hydrating is another 135 ms; both landed inside Lighthouse's window and cost 35 to 50 ms of Total Blocking Time. A `modulepreload` at idle compiled the chunk on the main thread, one 190 ms task in some runs; a `prefetch` only fills the HTTP cache.
- Focus is not a sign of the visitor: the jobs page's search box has `autofocus`, so a `focusin` trigger hydrated during Lighthouse's run whenever the focus landed after the loader ran.
- A URL with a search string hydrates at once: the server answers only the unfiltered first page, so anything else renders its loading state until the app runs.
- Effect UI keeps what is typed before it adopts the page and hands it to the fields' handlers, but drops clicks. The loader remembers the last click on a button only script can answer (not a link, a submit or a `popovertarget`, which the browser answers itself) and clicks it again once `hydrateEffect`'s `adopted` completes. A tap on Save as the visitor's first touch saves.
- `vite.config.ts` gives the loader `virtual:app`: the chunk's hashed URL, from emitting `hydrate.ts` as a chunk and exporting `import.meta.ROLLUP_FILE_URL_<ref>`, and a `load` that imports that URL. Importing the URL rather than the module keeps Vite's preload helper (1.5 KB) out of the loader. The chunk is emitted with `preserveSignature: "exports-only"`; without it Rolldown drops `hydrate` and everything only it reaches, and the chunk still builds, 40 KB smaller and dead.
- Until the visitor reaches for the page, saved and hidden jobs are not applied. A pointer moving over the page or a finger starting a scroll is enough.

## Where the snapshot is read from (`data.ts`, `entry.server.ts`, `worker.ts`)

- In the browser, paths are relative. On the server, a page reads the snapshot from the origin of the request it is answering.
- A download is judged by whether it decodes, not by its status: an error page is never the gzip or the JSON that was asked for.
- In production the Worker hands the handler the assets binding's `fetch`. The binding answers any hostname; only the path matters.
- The Vite plugin builds the handler from `entry.server.ts` with the built `index.html` baked in as its template. `vite build` imports that entry in Node, so it must not need anything only a Worker has.

## The visitor's saved and hidden jobs (`prefs.ts`)

They are job keys in `localStorage` and never leave the browser. Storage can be blocked outright; the site then just forgets.

Hiding a job stores it at once but leaves its row in place as a line that says so and offers Undo, with focus moved to it: one mis-click used to cost the row, and the only way back was to show every hidden job. The jobs page keeps in its model the keys hidden at the current address and leaves them out of the search's `hide`, so the answer, and with it every row's position, does not change until the address does. The app counts its address changes (`visit`) and the list is good only for the count it was made at: a filter, a page, a link and Back all end it with nothing to remember to reset, and Back to the same address does not bring the line back.

## Lists (`routes.ts`, `ui/`, `features/jobs/page.ts`)

- Every filter is a short string in the URL; multi-selects are comma lists.
- Numbers are formatted with a fixed locale so server and browser output are identical.
- The filter menus are native popovers (`popover="auto"` opened by a `popovertarget` button), so the browser closes one on Escape, on a click outside and when another opens, and none of it needs script. The view sets no `popoverOpen`, so the host leaves the open state to the browser.
- Salary and Date posted are sliders inside their menus, from Any on the left to the narrowest stop on the right. Each stop the thumb passes is a new search, since the search runs in the browser.
- The location menu folds: a region or country has a chevron beside its box, and only what is under an open row is drawn (4 rows closed, 123 open). Opening the menu opens exactly the rows marked part-ticked, so every pick is in view and a wholly ticked country stays shut. Which rows are open lives in the menu's own model and is reset each time the menu opens; the browser keeps the menu's own open state.
- A menu is a component (`ui/menu.ts`), so its folds, its filter text and its focus are its own and a page only hears the new pick. Location and Investor have a filter box: 135 places and 35 firms are too many to scan. It lists the choices with a word the text starts (`lon` finds London and Long Beach, not Barcelona), flat and with the parent's name where two share one; Enter ticks the first. The box takes focus as the menu opens only where the pointer is fine (`onMediaQuery`), since on a phone focus would raise the keyboard over a list most people tap. Arrow keys, Home and End move through a menu's choices, and Down on the closed-over button enters it.
- `/` puts the caret in a list page's search box and Escape empties it; both live in `SearchField`, so every page with a search has them.
- A row with something ticked under it but not itself ticked shows a minus box and reads as `aria-checked="mixed"`, so a closed section still says it holds a pick.
- In the nested location menu, ticking a region or country shows everything under it ticked. Unticking one of those unticks its parents and keeps its siblings; ticking the last unticked child ticks the parent instead. The URL keeps the fewest picks that say the same thing, so a ticked country is one slug, not its cities.
- The count of what the current filters leave is the first thing in the results: a `.summary` line that is also the live status, so a change is announced and a failure or an empty answer is said where the list would be. The search box's placeholder still says the count as the page's headline, but it vanishes with the first keystroke, which is exactly when the count starts to change. On the same line sit the sort, then Saved, Show hidden and Clear: with seven menus the filter row has no room for them at 1024px, where they were scrolled out of reach.
- The jobs filters sit behind the button at the end of the search box. The row starts open when the URL already holds a filter, so a shared link shows what narrowed it. A closed row keeps its space, so opening it moves nothing.
- An Investor choice cycles: the first click includes the firm, the second excludes it, the third clears it. The URL keeps both in `inv`, an excluded firm as `-<slug>`, so one parameter still clears and shares. A company backed by any excluded firm is left out, even one an included firm also backs. Exclusion is a filter on every row rather than part of the menu's own pick, so each firm's count already leaves out the excluded firms' companies, and an excluded firm shows no count, since it would read 0. Only Investor cycles: no one asked to exclude a status or a function, and excluding inside the location tree would also mean deciding what excluding a country does to its cities.
- Function, Level, Workplace, Status and Investor say beside each choice how many jobs it would leave, with every other filter still applied; the search counts them in the pass it already makes. Status lists only the statuses that would leave a job, or are ticked: no hiring company is inactive, so that choice would always read 0.
- A company's page links to the jobs list narrowed to that company (`company=`), where the company is a chip at the head of the filter row that one press removes. The chip takes the company's name from its shard, as a job's page does: the search's answer names a company only while one of its jobs still matches, so with filters that left none the chip read the slug. The company page itself lists only the newest 50 and has no search.
- Saved and Hiring now are toggle chips. Saved shows only once a job is saved, or while its filter is on, so it can still be turned off after the last job is unsaved.
- A click that dismisses a popover still lands on what is under it, and under the menus is a list of links. While a menu is open the results take no pointer events, so that click only closes the menu.
- How many rows of a company are open lives in the jobs page's model, not the URL: a shared link shows the same companies, each folded to its first three jobs.
- A keystroke in the search box reaches the page in 5 to 11 ms with the index loaded (dev build, 73,866 jobs), so the list is rendered whole on every change with no memoising.

## The design system (`styles.css`, `ui/`)

- `ui/tokens.css` holds every colour and type size and the spacing steps; `base.css` the page furniture; `controls.css` and `lists.css` the components. A measurement only one component has, such as a column's width or a gap that grows with the window, stays in that component's rule. The files load in cascade layers in that order, so a later file wins without specificity tricks. The view functions that emit those classes sit beside them in `controls.ts`, `lists.ts` and `page.ts`.
- The built stylesheet (about 4.6 KB gzip) is written into each page's `<style>` by `inlineCss` in `vite.config.ts`, and the file is not emitted. As a `<link>` it was the page's only render-blocking request, and `index.html` puts it after the module script, so it was found and fetched behind the script.
- The header and a page's band are two elements painted the same blue. The header's height is fractional (55.48px in a 1024px window), so both edges are antialiased against the white page behind them; the header overlaps the band by `--seam` so no light line can show between them.
- The site is light only. The blue band is the design and has no dark counterpart, so `color-scheme` says `light` and form controls follow it.
- A page renders its own `<main>`: a blue `.band`, then a `.body`. Jobs, Companies and Investors draw their band with `Band`: a `.headline` (the search, or the title) and one `.line` (the filters, or a sentence), so the blue is one height on all three at every width. The line never wraps: the jobs filters scroll sideways, since eight menus wrap to three lines at 375px and overflow at 1024px. An edge that has more beyond it fades out, driven by the row's own scroll position (`animation-timeline: scroll(self inline)`), so a cut-off label reads as more to come and a row that fits is left alone; a browser without scroll timelines shows no fade. The filter button overhangs the headline, which is otherwise shorter than the button on a phone. The two list pages share `Results`, which draws the summary line and holds the list while a newer answer is on its way.
- IBM Plex Serif is served from our own origin (`@fontsource/ibm-plex-serif`, latin subset, about 20 KB a file). The 400 and 500 weights are preloaded because every page uses them above the fold; 600 and italic are fetched only when a job description asks for them. Bold stays at 600 and not the preloaded 500: the only italic face is 400, and a browser thickens a face only when 600 or more is asked for, so at 500 bold italic draws exactly as plain italic.
- The latin subset has no arrows or stars, and a glyph it lacks is drawn from a fallback font and looks foreign. Icons are Lucide's shapes, imported by name so the bundle carries only those used (about 1 KB gzip). `IconSprite` writes each once per page as a `<symbol>`, and `Icon` draws one with `<use>`; stroke and fill come from `.icon` in `base.css`. Written inline in every row, the first jobs page carried 240 copies: 74 KB of its 227 KB, and 1,830 elements for the browser to parse and lay out.
- A menu choice that carries a `domain` draws its logo, which is how the Investor menus show each firm's. The images are lazy, so none is fetched until the menu opens.
- Logos are hotlinked from Google's favicon service (`www.google.com/s2/favicons`), which answers 404 for a domain it has no icon for. The image then shows its white rounded square, so every logo has a paper background. A domain that publishes no icon at all (conviction.com: no icon link, `/favicon.ico` 404, December 2026) gets a 128px WebP in `ui/logos/`, cut from the logo on its own homepage and bundled as a hashed asset.
- Rows far below the fold skip layout until scrolled near (`content-visibility`).
- A job row gives its title twice the width of its location. Below 72rem it becomes two lines with the title wrapped whole: on one line a 1024px window left the title 158px and cut 73 of 75, and a 1100px one still cut a third.
- A row's title link covers the whole row; the Save and Hide icons beside the title sit above it. They stay hidden until the row is hovered or holds focus, and only on a device that can hover; a saved job keeps its mark.
- An icon button is named by its `aria-label`, and inside a `.tips` group that label is its tooltip, drawn by CSS. A group arms itself after 400ms of hover by a registered `--tip` property whose transition has only a delay, so moving to the next icon in the group shows its tooltip at once. A row clips what it paints (`content-visibility`), so a row's tooltip sits beside its icon, not above it.
- A menu's panel hangs from its button by CSS anchor positioning and flips to the button's other edge when it would leave the window. On a phone it spans the window between the gutters instead, since a panel 14em wide fits beside neither edge of a button in the middle. A browser without anchor positioning draws the panel where it sits in the document, just under its button.

## Moving between pages (`app.ts`, `ui/base.css`)

- The router catches link clicks, so after hydration no page load happens and a cross-document view transition never fires. A route change whose path differs runs a same-document view transition instead; a change of search string alone (every filter, every keystroke) does not animate.
- `@view-transition { navigation: auto }` still covers real page loads: a click before the script has run, or a reload. It is set only without reduced motion; Effect UI already skips its own transition then.
- The header has its own `view-transition-name`, so it stays still while the page under it fades out and rises in.
- The band has one too, and its group is painted blue. Faded with the root, the old band was near 10% and the new one near 70% opaque 70ms in, so the white page showed through as a pale flash; now only the band's words fade, over solid blue.

## Deployment (`alchemy.run.ts`)

- `htmlHandling: "none"`, so `/` reaches the Worker rather than being answered with `index.html`.
- `memo: false`, because the snapshot is gitignored and the default input hash would miss it.
- Cloudflare serves files from `dist/client` itself and sends everything else to the Worker.
