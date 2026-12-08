# Web

`apps/web` is an Effect UI app, rendered on a Cloudflare Worker and hydrated in the browser.

## What the server renders (`catalog.ts`, `app.ts`)

- The server never opens an index. It renders only the unfiltered first page of jobs or companies, which the sync already worked out and wrote as JSON.
- The app's `live` flag turns on once the page runs in a browser, which is also when the visitor's saved and hidden jobs become known. Until then a query that is not the unfiltered first page is not asked at all (`answerable`), and the page shows its loading state.
- In the browser each index is downloaded once and every query is answered locally. A download that failed is not kept, so the next search asks again. The jobs page preloads `index.bin` so the download starts before the script that asks for it has run.
- The snapshot only changes when the site is redeployed, which is why queries stay fresh for an hour.

## Where the snapshot is read from (`data.ts`, `entry.server.ts`, `worker.ts`)

- In the browser, paths are relative. On the server, a page reads the snapshot from the origin of the request it is answering.
- A download is judged by whether it decodes, not by its status: an error page is never the gzip or the JSON that was asked for.
- In production the Worker hands the handler the assets binding's `fetch`. The binding answers any hostname; only the path matters.
- The Vite plugin builds the handler from `entry.server.ts` with the built `index.html` baked in as its template. `vite build` imports that entry in Node, so it must not need anything only a Worker has.

## The visitor's saved and hidden jobs (`prefs.ts`)

They are job keys in `localStorage` and never leave the browser. Storage can be blocked outright; the site then just forgets.

## Lists (`routes.ts`, `ui/`, `features/jobs/page.ts`)

- Every filter is a short string in the URL; multi-selects are comma lists.
- Numbers are formatted with a fixed locale so server and browser output are identical.
- The filter menus are native popovers (`popover="auto"` opened by a `popovertarget` button), so the browser closes one on Escape, on a click outside and when another opens, and none of it needs script. The view sets no `popoverOpen`, so the host leaves the open state to the browser.
- A click that dismisses a popover still lands on what is under it, and under the menus is a list of links. While a menu is open the results take no pointer events, so that click only closes the menu.
- Keyboard actions (j, k, s, x) act on the row that holds focus, read straight off the page. Hiding removes the row, so focus moves on before it goes.
- How many rows of a company are open lives in the jobs page's model, not the URL: a shared link shows the same companies, each folded to its first three jobs.
- A keystroke in the search box reaches the page in 5 to 11 ms with the index loaded (dev build, 73,866 jobs), so the list is rendered whole on every change with no memoising.

## The design system (`styles.css`, `ui/`)

- `ui/tokens.css` holds every colour and type size and the spacing steps; `base.css` the page furniture; `controls.css` and `lists.css` the components. A measurement only one component has, such as a column's width or a gap that grows with the window, stays in that component's rule. The files load in cascade layers in that order, so a later file wins without specificity tricks. The view functions that emit those classes sit beside them in `controls.ts`, `lists.ts` and `page.ts`.
- The header and a page's band are two elements painted the same blue. The header's height is fractional (55.48px in a 1024px window), so both edges are antialiased against the white page behind them; the header overlaps the band by `--seam` so no light line can show between them.
- The site is light only. The blue band is the design and has no dark counterpart, so `color-scheme` says `light` and form controls follow it.
- A page renders its own `<main>`: a blue `.band` holding its heading or search, then a `.body`. The two list pages share `Tally`, which says loading, failed or how many, and `Results`, which holds the list while a newer answer is on its way.
- IBM Plex Serif is served from our own origin (`@fontsource/ibm-plex-serif`, latin subset, about 20 KB a file). The 400 and 500 weights are preloaded because every page uses them above the fold; 600 and italic are fetched only when a job description asks for them.
- The latin subset has no arrows or stars. A glyph it lacks is drawn from a fallback font and looks foreign, so controls are words: Previous, Next, Save, Hide.
- Logos are hotlinked from Google's favicon service (`www.google.com/s2/favicons`), which answers 404 for a domain it has no icon for. The image then shows its white rounded square, so every logo has a paper background.
- Rows far below the fold skip layout until scrolled near (`content-visibility`).
- A job row gives its title twice the width of its location. Below 72rem it becomes two lines with the title wrapped whole: on one line a 1024px window left the title 158px and cut 73 of 75, and a 1100px one still cut a third.
- A row's title link covers the whole row; its buttons sit above it. Save and Hide stay hidden until the row is hovered or holds focus, and only on a device that can hover; a saved job keeps its mark.
- A menu's panel hangs from its button by CSS anchor positioning and flips to the button's other edge when it would leave the window. On a phone it spans the window between the gutters instead, since a panel 14em wide fits beside neither edge of a button in the middle. A browser without anchor positioning draws the panel where it sits in the document, just under its button.

## Deployment (`alchemy.run.ts`)

- `htmlHandling: "none"`, so `/` reaches the Worker rather than being answered with `index.html`.
- `memo: false`, because the snapshot is gitignored and the default input hash would miss it.
- Cloudflare serves files from `dist/client` itself and sends everything else to the Worker.
