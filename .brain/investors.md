# Investor sites

One connector per firm in `apps/sync/src/vc/`. Each returns `PortfolioCompany` records. Run `pnpm --filter @portfolio/sync start portfolio <slug>` to see what one returns today.

## The record (`connector.ts`)

- `website` is a URL or a bare domain. A company's domain is its identity, so a company without a website cannot be indexed.
- `status` is what the firm's site says. It is absent when the site does not say, which is different from "active".
- `hints` are URLs taken from the firm's job board. They usually name the company's board on its applicant tracking system, which saves detecting it.
- A firm whose site is down or redesigned keeps its last known portfolio; the sync stores each one under `portfolios/<slug>.json`.

## Sites and job boards together

Many firms have both a portfolio page and a hosted job board (Getro or Consider). The board covers more companies and gives websites, but says nothing of exits; the site says who exited but often gives names alone.

A firm whose site lists nothing a script can read is read from its board alone. Its companies then carry no status, and one that leaves the board, often by exiting, drops out of its portfolio without a word.

- `withBoard` reads the two at once, joins them, and gives the board's companies the status the site lists under the same name.
- `siteOnly` builds the connector for a site that gives names only, with or without a board. A website then costs one request per company, so only companies the board does not already cover are looked up, and each answer is remembered between runs under the investor's slug.
- `statusOf` reads the one word in a status field: "Current" and "Private" mean active; "Acquired", "Exit", "Exited", "Exits", "IPO", "M&A", "Public" and "SPAC" mean exited. Any other word, a funding stage say, is no status.
- `exitIn` reads a line of prose, for sites with no such field (Battery, BOND, Craft, Index, Khosla, Lux, Menlo). An exit worded anywhere in it ("Aquired by Adobe", "Majority stake sold to EQT", "Merged with Crunchtime", "Publicly listed: 2021", "Exited January 2025") or a stock ticker at its start ("NYSE: DASH") reads as exited. It is kept away from status fields because an exited company is never asked for jobs, so a stray word there would drop them without a sign.

## Hosts several firms share

- **Getro** (`getro.ts`): the page size is fixed by the server, whatever `hitsPerPage` asks for.
- **Consider** (`consider.ts`): its job listings link straight to each company's ATS, so a few of those links are good hints. Walking every job for them took 43 s for Lightspeed (16,425 jobs at the most it pages, 1,000) and 28 s for Sequoia on every run, though hints only matter to a company being searched for a board. So a company keeps where it is listed, and `considerHints` asks the board for that company's jobs alone (`query.companies`, by Consider's company id) only when it is searched. The search API only answers a session that loaded the board page first (412 otherwise); one session per board is shared for the run. Hints are a head start, not a step: a board that refuses the session is asked once, warned about once, and gives none for the run, and a company whose lookup fails is searched on its own site like any other. Each company carries `investorSlugs`, the funds the board's owner tagged it with.
- **WordPress** (`wordpress.ts`): asking for the page after an exactly full last page is a 400, not an empty list.
- **Sanity** (`sanity.ts`): a GROQ query against a public dataset.
- **Webflow** (`webflow.ts`): a collection list shows 25 or 100 rows a page under a `?<list id>_page=N` parameter. The id is the list's own, so each page's "next" link is followed rather than built.

## Firm by firm

- **a16z**: an exit names its buyer or its ticker, and the company may still be listed "Active".
- **Accel**: a public Sanity dataset. An archived company is hidden on the site and its page redirects. An exit is typed loosely ("Acquired", "Acquired ", "acquired", "IPO", "SPAC"); a second exit, when there is one, is the later. "Current status" is unset for some companies plainly still running, so its absence says nothing.
- **Bain Capital Ventures**: the list arrives as serialized React elements. A company with a website links to it under the label "Name - what it does"; every company has a title, and one that exited has a tag beside it saying how. The page shows nine companies and loads nine more at a time through a server action whose id changes with every site deploy. Some entries link to the firm's own write-up instead of the company. Its job board belongs to Bain Capital as a whole: every company is tagged `bain-ventures`, and the private equity arm's holdings (Guidehouse, PowerSchool, BRP) are also tagged `bain-pe`, so those are left out. Asking for the `bain-ventures` board alone, without its parent, returns one company.
- **Battery**: a card's last line is free text: "Active", "NASDAQ: AFRM", "Acquired by Intel", "Aquired by Adobe" (their spelling), "Acquired by Meta; Active", "Private", "Exited".
- **Bedrock**: a company is named only by its logo's alt text, as "Vercel logo". Bitcoin is listed too, and is not a company.
- **BOND**: a Gridsome site; the investments page draws `/assets/data/investments/index.json`, a path that does not change between deploys. It is about 1 MB because every company's logo is inlined as SVG. `investments_bond` is BOND's portfolio; `investments_kp` lists the partners' earlier Kleiner Perkins deals (Airbnb, Stripe, Uber) and is left out, since BOND did not make them. Links are protocol-relative (`//akasa.com/`) or empty. An exit is an aside to the name: "CLEAR (NYSE: YOU)", "Weights & Biases (CoreWeave acquired)".
- **Coatue**: the page size is fixed by the server. The only status other than active, "Exit", covers IPOs and acquisitions alike.
- **Conviction**: one hand-written page; the portfolio is the list under "Portfolio", each item's first link the company's website. The jobs page lists a few companies by a different name ("Latent Health" for "Latent") with one posting each.
- **Craft**: the portfolio page shows highlights only; the sitemap names every company page. Name, website, description and exit appear only on that page. An exit reads "Acquired by Uber in 2020", "IPO on May 10, 2019", both in turn, or nothing.
- **8VC**: a card's links are its page, website, Twitter and LinkedIn, in that order; one it lacks is "#". A hidden `stage` field holds a funding round, "Exited", or nothing (about half the cards).
- **Felicis**: a public Sanity dataset whose `status` is "current", "acquired" or "ipo". About a fifth of its companies have no website; its Consider board tags every company `felicis` and gives each a domain.
- **General Catalyst**: each company carries a true/false field per state; the first one set wins. The page parameter is a generated id, so each page names the next.
- **GV**: a public Sanity dataset. A name ending in " *" has exited, and `acquiredBy` says how in free text: "Acquired by Elastic, 2021", "Acquired in 2019", "NASDAQ: HOOD", a ticker then a buyer ("NASDAQ: ARMO<br>Acquired by Eli Lilly, 2018"), a buyer with no verb ("GI Partners and TA Associates, 2025"), or the company's own purchase ("NASDAQ: RVMD, Acquired EQRx 2023"). Its Consider board tags every company `gv`.
- **ICONIQ**: the growth portfolio is a Webflow list, 100 companies a page, each page saying how many there are ("Page 1 of 2"). The only status is a category, "IPO/Acquired". Some of those link to the buyer (Twistlock to paloaltonetworks.com, Heptagon to ams.com).
- **Index**: each company page describes itself as schema.org linked data. In the list, a link's first text node is the name and a stock ticker may follow it. The same slot also names acquirers and former names without saying which, so only a ticker is trusted.
- **Insight**: the page size is fixed by the server. Every route answers with JSON that is itself a JSON-encoded string. A row carries no status, but the list filters by one. The only other status, "Prior Investment", does not say how the firm got out, so every company not current is read as exited.
- **Khosla**: a card's corner reads "NYSE: DASH", "M&A: Databricks" or nothing. The site shows a curated third of what the firm's job board covers.
- **Lux**: read from the site's own search index; the portfolio page shows a curated eighth. A page's text gives the company's own milestones, then its neighbours'.
- **Menlo**: every company card arrives rendered as one HTML string. A card's last column reads "Acquired by Cisco", "NASDAQ: ROKU", "NASDAQ: POSH; later acquired by Naver" or nothing.
- **NVentures**: the portfolio page draws a static JSON file (`companies.json` beside its `bundle.js`) with name, website and industry only.
- **Obvious**: the page size is fixed by the server. The site's own "Load More" returns each page as an HTML fragment inside JSON. Companies that have not exited show no status.
- **Radical Ventures**: a WordPress site. The portfolio grid shows logos only, with an "Acquired" or "IPO" tag on exits; the REST API (`company`) gives names and links but no status, and keeps two companies the grid hides (RoadBotics, ClimateAi), so the grid decides who is listed. A website appears only on the company's page. Its Getro board (816) covers 54 of the grid's 60, under its own spelling of some names ("Reka AI", "Unlearn.AI").
- **Ribbit**: the companies are an array literal in the page's script, which is republished under a new hashed name on every site deploy.
- **Salesforce Ventures**: the API leaves the website out; only each company's page shows it, and a company without one still has the link, pointing nowhere. The API says who exited; only the page says how. A page's "Status" is Acquired, Public or Private, and a few name only a buyer.
- **Scale Venture Partners**: a Webflow list of every company, 25 a page, each row named with a status: "Current", "IPO", "M&A" or nothing. A website appears only on the company's page, as a "Website" button, and most exits and older holdings have none. Its Getro board (776) holds 63 companies, the firm itself among them, and misses most recent investments; several names differ from the site's ("Honeycomb.io", "Comet.ml", "Airspace"). System Initiative is left out on purpose: systeminit.com no longer resolves and its code is archived, and though its founders now build Swamp (swamp-club.com), that is another company (Elder Swamp Club, Inc.) and nothing public says one became the other.
- **Sequoia**: read from the site's own search index, one entry per page with its text as loose strings. The index is republished under a new hashed URL on every site deploy. A company's page dates its exits, as "IPO 2012" then "Acquired 2014"; the last one is its status.
- **South Park Commons**: the data is the JSON a page inlines for the grid it renders in the browser. A job names its company's domain and links to its ATS; companies that are not hiring show their website only on their own page. Every status other than "Acquired" is a funding stage.
- **Threshold Ventures**: threshold.vc answers every script with a Cloudflare challenge (403), so the portfolio is its Consider board at jobs.threshold.vc (`threshold-ventures`): 55 companies, each with a website.
- **Thrive Capital**: thrivecap.com names no company and never has, so the portfolio is its Getro board at jobs.thrivecap.com (collection 2105): about a hundred current holdings, each with a website. The board leaves some holdings out (Airtable was on it once). Checked and not read: the firm's internal Ethos site kept a logo list of 221 names, exits included, but went offline and stopped changing in April 2025; Thrive One, the firm's own records, needs a login; its 13F filings list only public holdings.
- **Y Combinator**: Algolia answers at most 1,000 hits per query and 50 queries per request, so the directory is read one batch at a time. The page's search key expires within two days, so it is read fresh each run.
- **Zeev Ventures**: a Duda site whose homepage carries the whole portfolio as base64 JSON in a widget's `data-widget-config`: name, website, an `exited` flag and an HTML write-up. A company not marked exited is under "Active Investments". Seal's website is DocuSign's blog post about buying it, and Novee's is the template value `www.company.com`. Names carry asides: "Navan (formerly TripActions)", "Flare (aka Marble)".
