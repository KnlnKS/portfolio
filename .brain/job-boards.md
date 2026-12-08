# Job boards

One connector per applicant tracking system in `apps/sync/src/ats/`. Run `pnpm --filter @portfolio/sync start board <ats> <board>` to see what one returns today.

## The contract (`connector.ts`)

- `Posting.description` is HTML exactly as the ATS serves it. It is never rendered as is; see "Descriptions" below.
- `boards(text)` finds board ids referenced by a careers page, in that connector's own encoding.
- `owner(board)` says who a board belongs to. It exists only where a guessed id can be verified.
- Pay is normalised to whole currency units per year.
- `locations` are free text, exactly as the board writes them: Greenhouse joins several into one string with `|`, `•` or `;`, some boards prefix country and state codes (`US-CA-Menlo Park`), and many put the workplace in the place (`Remote - US`, `New York, NY (Hybrid)`). `places.ts` reads them.
- A run downloads only what changed, in one of two ways.
  - Greenhouse, Ashby and Lever serve a whole board in one answer with an ETag, and answer `If-None-Match` with an empty 304 when nothing changed (Figma's Greenhouse board is 634 KB compressed otherwise). None of them can list only the jobs changed since a date. Their connectors fetch with `fetchJsonCached` (`http.ts`), which keeps each answer under `answers/<url>.json` and hands it back on a 304. What is kept is the board's answer, cut down to the fields its schema declares, not the postings read from it: a connector reads it afresh every run, so a fix to a connector shows on the next run without clearing anything. The kept answer also stands in when a board answers 429 or a 5xx after the retries, with a warning: Greenhouse refuses a dozen or so boards in a burst when syncs run close together (16 on a cold refill, 14 and 15 on the two runs after it), and each of those companies showed no jobs until the next run. A 404 or 410 is never covered this way, because that is how a board is known to be gone, and neither is an answer that no longer decodes. Node's fetch adds `Cache-Control: no-cache` to any request carrying `If-None-Match`, and Lever (Express) then always answers 200 with the whole board, often after 2-8 s; sending our own `Cache-Control: max-age=0` stops fetch adding it, and Lever answers 304 in about 0.15 s. Even so, about one Lever request in fifteen takes 1-13 s to send its first byte, at random across boards and servers, so a revalidation that has not answered in 2 s is sent once more and the first answer wins. `fetchJsonCached` asks for this; the client does the sending, under its retries, so a board that keeps refusing is still asked six times and not eleven.
  - `incremental` is for systems whose list carries no description, date or pay, so each job costs one more request. It keeps a board's postings under `postings/<ats>/<board>.json`, asks only for ids it has not seen, and keeps every detail it got even when others failed: a board answers only when it has all of them, but a large board then fills in over a few runs instead of starting over each time.

## System by system

- **Greenhouse**: salary ranges carry no interval; anything very small can only be an hourly rate. Job links often point at a third-party careers host, so only the board's company name says whose board it is. The API serves the description HTML entity-escaped.
- **Lever**: EU-hosted sites live on a separate instance; their board id is `eu:<site>`.
- **Ashby**: a board's public page names its organization in the data it boots from. `isRemote` is also true for hybrid roles, so it only breaks a tie.
- **Rippling**: the employment type's `id` holds the human-readable label ("Salaried, full-time"). Without `groupJobsByLocation` the list repeats a job once per location. The list carries no description, date or pay.

## Finding a company's board (`detect.ts`, `board.ts`)

- Hints from the investor's job board are tried first. Then careers links are followed from the company's homepage, and job links from those pages.
- Board URLs hide inside JSON blobs and query strings as often as in hrefs, so pages are searched as text.
- Of the boards a page references, those named like the company come first.
- Failing that, an id is guessed from the company's name. A guessed id resolves to _some_ company more often than not, so a guess only counts when the board names this company's website or exact name.
- Guesses from every company in flight land on the same two hosts, which is why they share one limit (`Guessing`).
- Only "no such board" is an answer. Anything else leaves the question open, and detection fails rather than report "none", so that "none" always means the company was looked for properly.
- Several boards can be live at once, typically a stale one left behind after a migration, so the first candidate that actually has postings wins.
- Career links are followed even when they leave the company's site, because careers pages often live on another host. A page on somebody else's site vouches only for a board named after the company. Pages hosted on Notion or Medium name Notion's and Medium's own boards, a community job board names its members', and an acquirer's careers page names the acquirer's.
- The company's site is its domain plus wherever that domain forwards, which is how a renamed company is still found. A page counts as its own when it was asked for there or landed there.
- A page of the company's own that names more than three boards, none of them its namesake, is a list of other employers: a job board it sells, an investor's portfolio jobs, a market map. Among 180 detections whose board was not named after the company, every such page was a list (4 to 390 boards) and no real careers page named more than two.
- What this gives up: a company whose only careers link points at its parent's site (Splunk at Cisco, Tink at Visa) has no board, instead of the parent's whole board. Re-detecting those 180 kept 136, corrected 5 and left 33 without a board; 2 of the 33 were renames that kept the old site up: OpenFin, whose new name Here is listed in its own right and holds the board, and Outbrain, pinned in `overrides.ts`.
- When several companies still end up claiming one board, `claims.ts` settles it.
- A company with no board is looked for again after 14 days. A board that answers 404 or 410 is dropped; when none is left the company is detected afresh on the next run.

## Normalising a posting (`normalize.ts`)

- Each ATS spells employment its own way: "FullTime", "Full time", "SALARIED_FT".
- A pay figure below the floor is a rate nobody annualised, not a salary.

## Descriptions (`description.ts`)

Postings are third-party HTML of every vintage. Reading them into a small document of headings, paragraphs and lists drops their styling and anything unsafe, and lets every description render in the site's own type. A paragraph that is one short bold run is a heading in all but markup.
