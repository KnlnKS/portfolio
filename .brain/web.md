# Web

## Loading (`catalog.ts`, `entry.client.ts`, `hydrate.ts`, `vite.config.ts`)

- `index.bin` is not preloaded: a 2 MB preload shares the first round trips with the HTML, CSS and fonts, and took PageSpeed's mobile LCP from 1.2 s to 11.6 s.
- The first touch asks for the list's index too, not the first search: at 9 Mbps the 4.2 MB took 3.5 s after the last key, and 0.07 s when the page was touched 4 s earlier. A browser asking to save data, and a visitor on a company's page, wait for a search.
- The app's script waits for the visitor's first click, key, pointer or touch. Run at idle, evaluating it (120 to 150 ms on PageSpeed's mobile CPU) and hydrating (135 ms) cost 35 to 50 ms of Total Blocking Time. The loader uses `prefetch`, not `modulepreload`, which compiled the chunk on the main thread (190 ms).
- WebKit has neither `requestIdleCallback` nor `prefetch` (`relList.supports` says no, and the link asks for nothing), so there the loader preloads the chunk after `load`, as a script with `crossorigin`: the import then reuses it, where a low-priority `fetch` of it was downloaded a second time. The state file is not preloaded, since WebKit fetched it again: it is served `must-revalidate` (Playwright's WebKit 1.64, December 2026).
- Hydration starts in a task of its own, after the one that evaluates the app's script. On a link with a query the script runs at once, and the two were one task of 170 to 190 ms at 4x CPU: Lighthouse's blocking time there was 73 to 91 ms together and 29 to 59 ms apart. A split saves 50 ms at most, and with the CPU slowed twice as far, nearer PageSpeed's machine, the same link read 217 ms and 203 ms. What is left is the two tasks themselves, about 80 ms evaluating and 90 ms hydrating; inflating the index (35 ms), decoding and searching it (20 ms) and drawing the rows (40 ms) never make a task of 50 ms.
- Focus does not trigger hydration: the jobs search box has `autofocus`, so `focusin` fired during Lighthouse's run.
- A prerendered page keeps its hydration state in a file beside it: inline it was 6.3 KB of the page's 15.9 KB brotli, and without it `/` fits the first round trip (FCP 904 to 776 ms, LCP 1204 to 1076 ms locally).
- Effect UI keeps typing done before it adopts the page but drops clicks, so the loader replays the last click on a button only script can answer. It waits until the app is live, which is when it has read the saved and hidden jobs: replayed at adoption, Chromium still found the star without any. A button with the native `disabled` gets no click to replay, so the star and the eye use `aria-disabled`.
- A visitor with jobs saved or hidden wakes the app at once: the prerendered page knows of neither, so the star stayed grey and the hidden jobs stayed listed until the first touch, then left from under the finger.
- Lighthouse's mobile model spends 750 ms before the first byte of any HTTPS page: DNS, TCP, TLS and the request at 150 ms a round trip, whatever the server did. PageSpeed's FCP and LCP cannot read lower, and read 0.8 s when the model counts only the document. They read 0.94 s when the loader ran before the first paint and its last task took 10 ms or more on PageSpeed's machine, where every download takes 1 ms: the model then adds a round trip for the script and that task at 4x. The page observed there painted at 252 ms.
- The loader stays a file. Written into the page, parsing, the module and the first layout are one task, which the model counts whole toward FCP: 640 to 656 ms simulated on localhost at 2x CPU against 604 to 607 as a file, where the floor is 600.
- The loader imports the chunk's URL, not the module, to keep Vite's 1.5 KB preload helper out. The chunk needs `preserveSignature: "exports-only"`, or Rolldown drops `hydrate` and still builds, 40 KB smaller and dead.
- The loader focuses a search box that holds a search before it moves the cursor to the end: `autofocus` leaves the cursor at the start, and WebKit applies it after the script has run, which put the cursor back.
- `vite build` imports `entry.server.ts` in Node, so it must not need anything only a Worker has.
- A download is judged by whether it decodes, not its status: an error page is never the gzip or JSON asked for.
- A job's age is worded from the visitor's clock (`hour.ts`): rows carry the hour posted, since a prerendered `/` is as old as the last sync, which GitHub starts every 4 to 6 hours. Effect UI never refetches a hydrated query while it adopts the page, and the App already watches `CurrentHour` by then, so `RereadHour` invalidates it at wake.

## Lists (`features/jobs/page.ts`, `ui/`)

- Until the app is live a row has no Save or Hide button and a menu no choices: the first jobs page fell from 1,846 elements to 974 and from 118 KB to 70 KB (10.8 to 9.5 KB brotli), and its style recalculation from 17 ms to 10 ms at 4x CPU. With a mouse the buttons are invisible until a row is hovered, and hovering wakes the app; on a phone they appear at the first touch. `--buttons` holds their width so no title moves.
- A menu opened before it has choices stays hidden until they arrive: empty, its panel flashed for the 0.2 s a mid-range phone takes to wake.
- Hiding a job leaves an Undo line in its place and holds every row still until the address changes: one mis-click used to cost the row.
- While a menu is open the results take no pointer events: a click that dismisses a popover still lands on the links under it.
- A menu closes when focus lands outside it, from the loader: a native popover stays open when Tab leaves it, and the same few lines as an Effect UI mount on each menu added 2.8 KB gzip to the chunk against 60 B here.
- A menu's filter box takes focus on open only where the pointer is fine, since on a phone it raises the keyboard over the list.
- A choice nothing matches stays in its menu, dimmed, so the menu keeps its shape as filters change: for senior engineers at $200k and up, 61 of 174 locations are empty, and a menu without them would answer a search for one with "Nothing matches".
- The result count is a line above the results, which is also the live status: in the search placeholder it vanished on the first keystroke, just when it changes. The sort and toggles share that line, so the filter row has the window's width: at 393px three filters show whole where one and a half did.
- A company chip takes its name from the company's shard: the search names a company only while one of its jobs matches.
- A company's description reaches the jobs list only when its name or logo is hovered, from its shard (4.6 KB gzip on average): carried in the index, the 3,368 hiring companies' descriptions were 134 KB gzip on a 2.9 MB download, and 1.2 KB brotli on the first page's 4.7 KB. The fetch waits 150 ms, so a sweep down the list asks for the shard of the company the pointer stops on, not of every company it crosses.
- A keystroke reaches the page in 5 to 11 ms with the index loaded (73,866 jobs), so the list is rendered whole without memoising.

## Styles and assets (`ui/`)

- The stylesheet (4.6 KB gzip) is inlined into each page: as a `<link>` it was the only render-blocking request, fetched behind the module script.
- The header overlaps the band by `--seam`: its height is fractional (55.48px at 1024px), so both edges antialias against white and a light line showed between them.
- Filter rows scroll sideways rather than wrap: wrapped, they took three lines at 375px.
- IBM Plex Serif is self-hosted from @fontsource/ibm-plex-serif 5.3.0, cut with fontTools 4.64: `python3 -m fontTools.subset <file> --unicodes='*' --layout-features='kern,liga,ccmp,mark,mkmk' --no-hinting --desubroutinize --flavor=woff2`. Without hinting, which only Windows' old rasteriser used, the two faces every page draws fell from 40 KB to 26 KB.
- No face is preloaded: Chrome holds the first paint for a preloaded font, about 100 ms when the font is slower than that. With the fonts 200 ms away the first paint came 140 ms after the HTML with the preloads and 31 ms without. PageSpeed's machine gets them in 1 ms, so its numbers do not show this.
- Fallback faces are Georgia, or Times New Roman or Liberation Serif on Linux where PageSpeed runs, sized to Plex from advance widths weighted by English letter frequency: adjusted Georgia sets the first page's titles within 0.8% of Plex, raw Georgia 7% narrower. Plex 500 is 2% wider than 400, so each weight has its own.
- Bold is 600, not 500: the only italic face is 400, and a browser synthesises bold only at 600 or more, so at 500 bold italic drew as plain italic.
- Icons are a per-page `<symbol>` sprite: inline, the first jobs page carried 240 copies, 74 KB of its 227 KB. The latin font subset has no arrows or stars, and a fallback glyph looks foreign.
- Logos are served from the site, `/logos/<domain>.webp`, which the sync writes: from Google's favicon service they took two more connections beside the fonts, and Lighthouse counted the gstatic redirect toward LCP (about 450 ms on mobile). They stay at low priority so they never go out beside the fonts.
- The snapshot says which companies have a logo, since a request for a file that is not there falls through to the Worker; the rest draw their initial. Only listed companies and investors get one: the Free plan takes 20,000 files a version, and logos for all 15,059 recorded companies would have filled three quarters of it (December 2026).
- Rows have no `content-visibility: auto`: it laid rows out at a 56px placeholder where a phone row is 70 to 94px (CLS 0.017 every mobile run), and layout was faster without it (54 against 70 to 91 ms).
- Below 72rem a job row becomes two lines: on one line at 1024px the title had 158px and 73 of 75 were cut.
- On a phone a menu panel spans the window: 14em fits beside neither edge of a central button.

## Moving between pages (`app.ts`, `ui/base.css`)

- After hydration the router catches link clicks, so cross-document view transitions never fire and the app runs same-document ones, for path changes only.
- The old page stays opaque while the new one fades in over it. Fading both at once left them near transparent together, and the white root showed for 100 to 217 ms in 3 of 6 navigations.
- The band has its own `view-transition-name` with a blue group: faded with the root, the old and new bands were near 10% and 70% opaque 70 ms in, and the white page flashed through.
- A company's logo is named only while a transition of type `company` runs: named all the time, one that was merely hovered hung over the next tab as it faded.
- Chromium drops a transition when the page is wider than the phone on either side of it ("Viewport size changed"), so a sideways overflow shows up as missing motion.

## Deployment (`alchemy.run.ts`, `worker.ts`)

- `htmlHandling: "none"`, so `/` reaches the Worker instead of `index.html`; `memo: false`, because the snapshot is gitignored and the input hash would miss it.
- The two list pages are prerendered at deploy: 105 to 120 ms to first byte against 170 to 360 ms rendered in the Worker, for the same page, since the snapshot changes only on deploy. `pnpm gate` builds without prerendering.
- For a minute after a deploy Cloudflare can answer the page from one version and its scripts from another. A new page's script was still a 404 some 50 s after a deploy and came back within 72 s; every script of an earlier version is a 404 for good. So a page whose script fails asks the site which scripts it names now, not for its own again (`index.html`, written into the page since no script can be counted on).
- It reloads only once it has imported the app: when it only checked that the app was served, a browser that could not run it, or blocked it, reloaded about once a second. It fetches the app with `no-cache` first, since WebKit answers a later import with the 404 its preload got, even after a reload.
- The script in the page adds 0.5 KB brotli to 14 KB, which costs no round trip: Cloudflare's first flight carries at least 47 KB.
- The assets binding answers any hostname; only the path matters.
- The Worker's cron starts the sync each hour through `workflow_dispatch` (`dispatch.ts`). GitHub's own `schedule` for `7 * * * *` started it five times on 18 December 2026, from 02:03 to 23:31 UTC and never at :07: GitHub delays scheduled runs under load and drops some. A dispatched run is queued instead. `SYNC_DISPATCH_TOKEN` is a fine-grained token with Actions write on this repository, an Actions secret the deploy binds to the Worker.
- A shared link's address and image are built on a constant (`SITE`): crawlers want absolute URLs, and the prerender renders under `prerender.invalid`, so the request's origin cannot supply one. A company's card is its logo on a small `summary` card. The file is 64 px, under the 144 px X and the 200 px Facebook ask of an image, so those two show a company's words alone. `card.png` is a headless Chrome screenshot of a 1200 by 630 page in the site's blue and Plex Serif.
- A site without a `robots.txt` still answers one: Cloudflare serves its own notice about content signals there, with a 200 and no sitemap line (December 2026).
