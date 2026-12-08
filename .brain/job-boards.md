# Job boards

One connector per applicant tracking system in `apps/sync/src/ats/`. Run `pnpm --filter @portfolio/sync start board <ats> <board>` to see what one returns today.

## The contract (`connector.ts`)

- `Posting.description` is HTML exactly as the ATS serves it. It is never rendered as is; see "Descriptions" below.
- `boards(text)` finds board ids referenced by a careers page, in that connector's own encoding.
- `owner(board)` says who a board belongs to. It exists only where a guessed id can be verified.
- Pay is normalised to whole currency units per year.
- `locations` are free text, exactly as the board writes them: Greenhouse joins several into one string with `|`, `•` or `;`, some boards prefix country and state codes (`US-CA-Menlo Park`), and many put the workplace in the place (`Remote - US`, `New York, NY (Hybrid)`). `places.ts` reads them.
- `incremental` is for systems whose list carries no description, date or pay, so each job costs one more request. It keeps what it fetched under `postings/<ats>/<board>.json` and asks only for ids it has not seen.

## System by system

- **Greenhouse**: salary ranges carry no interval; anything very small can only be an hourly rate. Job links often point at a third-party careers host, so only the board's company name says whose board it is. The API serves the description HTML entity-escaped.
- **Lever**: EU-hosted sites live on a separate instance; their board id is `eu:<site>`.
- **Ashby**: a board's public page names its organization in the data it boots from. `isRemote` is also true for hybrid roles, so it only breaks a tie.
- **Rippling**: the employment type's `id` holds the human-readable label ("Salaried, full-time"). Without `groupJobsByLocation` the list repeats a job once per location. The list carries no description, date or pay.
- **Workday**: a board id is `<tenant>/<pod>/<site>`, for example `nvidia/wd5/NVIDIAExternalCareerSite`. It rejects a page size above 20. Descriptions and real dates are detail-only. Only the first page reports `total`, and an offset past the end wraps around to page one, so the page count must come from the first page.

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
