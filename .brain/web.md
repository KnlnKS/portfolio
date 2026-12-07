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

## Lists (`routes.ts`, `views.ts`, `features/jobs/page.ts`)

- Every filter is a short string in the URL; multi-selects are comma lists.
- Numbers are formatted with a fixed locale so server and browser output are identical.
- A row shows the workplace only when the location does not already start with it; "Remote · Remote - US" says it twice.
- The filter menus are native `<details>`, which keeps them script-free.
- Keyboard actions (j, k, s, x) act on the row that holds focus, read straight off the page. Hiding removes the row, so focus moves on before it goes.

## Styles (`styles.css`)

- Rows far below the fold skip layout until scrolled near (`content-visibility`).
- A row's title link covers the whole row; its buttons sit above it.

## Deployment (`alchemy.run.ts`)

- `htmlHandling: "none"`, so `/` reaches the Worker rather than being answered with `index.html`.
- `memo: false`, because the snapshot is gitignored and the default input hash would miss it.
- Cloudflare serves files from `dist/client` itself and sends everything else to the Worker.
