# Investor sites

One connector per firm in `apps/sync/src/vc/`, each returning `PortfolioCompany` records.

## The record (`connector.ts`)

- `website` is a URL or a bare domain. A company's domain is its identity, so one without a website is not indexed.
- `status` is what the firm's site says, and is absent when it says nothing, which is not "active".
- `hints` are URLs from the firm's job board, usually naming the company's board on its ATS.
- A firm whose site is down or redesigned keeps its companies: discovery rebuilds its list from the records that name it. A cached copy of the last list was used before, and one that no longer decoded read as empty, unlisting 610 of Insight's companies (December 2026). A record holds the highest status any firm gave, so while one firm is down another's correction (acquired back to public) does not land.

## What each firm reports

| Firm | Active | Public | Acquired | Inactive |
| --- | --- | --- | --- | --- |
| Y Combinator, Union Square Ventures | ✓ | ✓ | ✓ | ✓ |
| a16z, Accel, Amplify, Battery, Bessemer, CRV, Felicis, General Catalyst, Greylock, IVP, Lightspeed (none for a quarter of its list), Madrona, NEA, Norwest, Salesforce Ventures, Sapphire, Scale | ✓ | ✓ | ✓ |  |
| Coatue, Insight, Kleiner Perkins, Zeev (exits not told apart) | ✓ |  |  |  |
| Bain Capital Ventures, BOND, Craft, First Round, GV, Khosla, Lux, Menlo, Neo, Obvious, Radical, Sequoia, Spark |  | ✓ | ✓ |  |
| Index (tickers only) |  | ✓ |  |  |
| Dragonfly, Initialized, South Park Commons |  |  | ✓ |  |
| 8VC, ICONIQ ("Exited", "IPO/Acquired" only), Founders Fund, Bedrock, Conviction, NVentures, Redpoint, Ribbit, Contrary; Atomico, Thrive, Threshold (read from their boards alone) |  |  |  |  |

## Sites and job boards together

Many firms have a portfolio page and a hosted job board (Getro or Consider). The board covers more companies and gives websites but says nothing of exits; the site says who exited but often gives names alone. A firm whose site lists nothing a script can read is read from its board alone: its companies carry no status, and one that leaves the board, often by exiting, drops out silently.

- `withBoard` reads both and lists a company named on both once, with the board's website and the site's name, status and description. The board's description wins only where the site's is blank (Kleiner's older holdings, five of Sapphire's) or the board's alone is 40 to 160 characters. Kept apart, the two copies became two companies wherever their websites differ (Insight's site gives alasco.de, its board alasco.com): 305 names in one December 2026 run.
- `lookedUp` reads a site that gives names only and finds each website and description on the company's own page: one request per company, remembered between runs under the investor's slug. A website from `overrides.ts` wins over the page's; the page still gives the description.
- `statusOf` reads a status field's one word: "Current" and "Private" are active; "IPO", "Public" and "SPAC" public; "Acquired" and "M&A" acquired. A word that says a company exited but not how ("Exit", "Exited", "IPO/Acquired") is no status, like a funding stage; a person settles it in the record.
- `exitIn` reads a line of prose (Battery, BOND, Craft, GV, Index, Khosla, Lux, Menlo, Norwest and others). A purchase anywhere in it ("Aquired by Adobe", "Merged with Crunchtime") is acquired, even beside a ticker ("NASDAQ: POSH; later acquired by Naver"), since the sale came later. Otherwise a listing ("IPO: 2021") or a leading ticker ("NYSE: DASH", "Nasdaq: FEYE") is public. A stake sale ("Majority stake sold to EQT") is no status: a buyout often leaves the company independent and hiring (Egnyte). Prose is kept away from status fields because an acquired company is never asked for jobs, so a stray word would drop them silently.

## Descriptions (`companies.ts`)

A company takes the first description in `DESCRIBED_BEST_BY` order that is 40 to 160 characters and not cut short with "…", or failing that the first at all. The record keeps who wrote it (`describedBy`) and the company page credits them. The order comes from a December 2026 audit of the same companies across every firm:

- Best is one neutral sentence of 90 to 150 characters saying what the company is (a16z's Stripe: "Stripe is a suite of APIs powering online payment processing…"). Menlo, Redpoint, Amplify, a16z and Founders Fund write that way.
- Under about 40 characters is a slogan ("Belong Anywhere", "Design together."). Over about 200 adds customers, mission or news, and goes stale.
- Board copy is the board's, not the firm's: firms on Getro share its text for nearly every company (26 of 29 between General Catalyst and 8VC), accurate but 3 to 6 sentences long; every Consider board serves the company's own careers page, half of it first person. Both rank below every firm's own words, with the company's homepage meta description between them.
- Some sources cut their text (YC's one-liners at 70 characters with "…", Salesforce Ventures' excerpts mid-sentence) or put exits there (51 of Sapphire's 195 read "Acquired by SAP (2011)").

A company whose best description does not fit, or is a Consider board's, has its homepage read once for a meta description (`site-descriptions` in the cache). Before this, about 6,200 of 13,760 companies had none that fit.

Where a firm's own copy is when the list does not carry it:

- **Index**: the company page's linked data, `Organization.description`.
- **Battery**: `.comp-writeup` on the company page, up to its first `<br>`.
- **General Catalyst**: the rich text under the company page's heading (109 of 632); the meta description is boilerplate.
- **Scale**: the company page's meta description.
- **Radical**: Yoast's `description` in the WordPress API; `.co-tagline` is a slogan.
- **Insight**: the first paragraph of `.partnership-content-sec1`; the rest is a case study. The site answers other routes (`/wp-json/`) with a page asking automated tools to stop.
- None: Coatue, Ribbit, NVentures, Zeev, BOND, Conviction, First Round (`statement` is an "Imagine if…" line).

## Hosts several firms share

- **Getro** (`getro.ts`): the server fixes the page size, whatever `hitsPerPage` asks.
- **Consider** (`consider.ts`): every firm's board is one service (each host a CNAME of boards.consider.com) that answers ten requests at once from one address and refuses the eleventh with a 405; at thirteen boards two or three firms were refused every run, so all share eight turns. Its search answers only a session that loaded the board page first (412 otherwise), so one session per board serves the run. Job listings link each company's ATS, but walking every job took 43 s for Lightspeed, so `considerHints` asks for one company's jobs (`query.companies`) only when that company is searched for a board. A board that refuses its session gives no hints for the run, with one warning, and its firm reads as down. `investorSlugs` are the funds the board's owner tagged a company with.
- **WordPress** (`wordpress.ts`): the page after an exactly full last page is a 400, not an empty list.
- **Sanity** (`sanity.ts`): a GROQ query against a public dataset.
- **Webflow** (`webflow.ts`): a list pages under `?<list id>_page=N`, with a list-specific id, so each page's "next" link is followed rather than built.
- **Next.js** (`next.ts`): an App Router page streams its data as `self.__next_f.push` chunks that join into JSON rows. `nextList` takes the first list of objects in which one has a given key; a rendered element is also a list, of a tag, name and props, so a list holding anything but objects is passed over.

## Firm by firm

- **a16z**: an exit names its buyer or ticker, and the company may still be "Active".
- **Accel**: Sanity. An archived company is hidden and its page redirects. Exits are typed loosely ("Acquired ", "acquired", "SPAC"); of two, the second is later. "Current status" is unset for some companies still running.
- **Amplify**: Sanity, 126 companies, `status` "Active", "Acquired", "IPO", "Crypto" or unset. Consider board `amplify-partners` at talent.amplifypartners.com; jobs.amplifypartners.com is a dead Getro address.
- **Atomico**: atomico.com answers every script, robots.txt included, with Vercel's checkpoint (429), so the portfolio is its Getro board (collection 36986).
- **Bain Capital Ventures**: the list arrives as serialized React elements; a website is linked as "Name - what it does", and an exit is a tag beside the title. More load through a server action whose id changes every deploy. Some entries link the firm's own write-up. The job board is Bain Capital's as a whole: private equity holdings carry `bain-pe` beside `bain-ventures` and are left out; asking for `bain-ventures` alone returns one company.
- **Battery**: a card's last line is free text ("NASDAQ: AFRM", "Aquired by Adobe", "Acquired by Meta; Active", "Exited"). A website appears only on the company's own page (not in the cards, `/wp-json` or the theme's `admin-ajax`). The site answers about 40 pages a minute and a Cloudflare 429 after; at 36 a minute all 100 were answered, so it is asked once every 1.65 s (`client.ts`), about five minutes for the 190 companies its board does not cover. Its robots.txt asks a `Crawl-delay` of 600 s, which would take a day and a half and is not kept.
- **Bedrock**: a company is named only by its logo's alt text ("Vercel logo"). Bitcoin is listed and is not a company.
- **BOND**: a Gridsome site; `/assets/data/investments/index.json` is stable across deploys (about 1 MB of inlined SVG logos). `investments_bond` is the portfolio; `investments_kp` lists the partners' earlier Kleiner deals and is left out. Links are protocol-relative or empty. An exit is an aside to the name: "CLEAR (NYSE: YOU)", "Weights & Biases (CoreWeave acquired)".
- **Coatue**: fixed page size. "Exit" covers IPOs and acquisitions alike.
- **Contrary**: a public Prismic repository (`contrarycap-com`), 42 `portco` documents with name, description and website, 100 a page at the master ref. The `investments` document is not read. Its Consider board (`contrary`) uses longer names ("Base Power", "Nomic AI"), which pair by domain in discovery.
- **Conviction**: one hand-written page; each item under "Portfolio" links its website first. The jobs page names some companies differently ("Latent Health").
- **Craft**: the portfolio page shows highlights; the sitemap names every company page, the only place with name, website, description and exit ("Acquired by Uber in 2020", "IPO on May 10, 2019").
- **CRV**: Sanity, 192 companies, described by `about` (portable text). `timeline` lines ("May 2018 - Acquired by Cisco", "November 2021 - IPO (BRDS)") end with the status; "Partnered" is active. jobs.crv.com points at a Consider board that is gone (404).
- **Dragonfly**: Sanity, 112 `portfolioItem`s. An exit is in the name ("Axelar [Acquired]") with no link; `subtitle` is a sector. Its Gem board (`dragonfly-careers`) holds only "Dragonfly Portfolio" postings, so dragonfly.com, once listed as a company, is the firm's own domain and dropped. No portfolio job board.
- **8VC**: a card links its page, website, Twitter and LinkedIn in that order, "#" for one it lacks. A hidden `stage` holds a round, "Exited", or nothing.
- **Felicis**: Sanity, `status` "current", "acquired" or "ipo". A fifth of companies have no website; its Consider board gives each a domain.
- **First Round**: Sanity, 198 companies, `status` "acquired" or "ipo" on 35. Its Consider board (`first-round-capital`) forwards every page to a sign-in that still carries the session and token the search accepts without an account (December 2026). If that closes, the firm reads as down.
- **General Catalyst**: a true/false field per state; the first set wins. Each page names the next by a generated id.
- **GV**: Sanity. A name ending " *" has exited, and `acquiredBy` says how in free text: "Acquired by Elastic, 2021", "NASDAQ: HOOD", "NASDAQ: ARMO<br>Acquired by Eli Lilly, 2018", a buyer with no verb ("GI Partners and TA Associates, 2025"), or the company's own purchase ("NASDAQ: RVMD, Acquired EQRx 2023"). `gvStatus` sets the own purchase aside (Revolution Medicines is public), and a verbless buyer is no status.
- **ICONIQ**: a Webflow list, 100 a page, saying "Page 1 of 2". The only status, "IPO/Acquired", is a category; some of those link the buyer (Twistlock to paloaltonetworks.com).
- **Index**: each company page is schema.org linked data. In the list a link's first text node is the name, and the slot after it names tickers, acquirers and former names alike, so only a ticker is trusted.
- **Initialized**: Next.js `/portfolio` streams 188 companies with `websiteUrl`; `/jobs` streams postings with company names and ATS links, 23 of 100 under another spelling ("Apollo GraphQL") or none on the portfolio ("Stealth"). An exit is prose after the name ("Cron, acquired by Notion, is…"). Some sold companies link their buyer.
- **Insight**: the server fixes 12 a page, about 160 requests a run. Cloudflare answers too many with a 429 page and refuses everything for about ten minutes; at one request every 1.5 s all 170 were answered, so that is its pace (`client.ts`). Every route answers JSON encoded inside a JSON string. Rows carry no status but the list filters by one; "Prior Investment" does not say how the firm got out.
- **IVP**: a GraphQL API at cms.ivp.com/api returns every company in one request (`companiesPage(returnAll: true)`), each "Active", "Public" or "Acquired". Consider board `ivp`.
- **Khosla**: a card's corner reads "NYSE: DASH", "M&A: Databricks" or nothing. The site shows a curated third of what its job board covers.
- **Kleiner Perkins**: WordPress `company` posts whose `acf.timing` is "Current" or "Prior". "Prior" does not say how a company left, and its caption is a bare ticker or buyer ("HLIT", "GE") with nothing to tell them apart, so it is no status. Consider board `kleiner-perkins`.
- **Lux**: read from the site's search index; the portfolio page shows a curated eighth. A page gives the company's milestones, then its neighbours'.
- **Madrona**: `/companies/` carries all 219 cards, some linking the company on its Getro board (151). `?status=exit` lists those that left; the rest are active. An exit card's "Investment Journey" says how in lines ("Public April 2018", "NYSE: SMAR"); as one text, the heading runs into the first line ("JourneyAcquired"). The WordPress API has no websites.
- **Menlo**: every card arrives as one HTML string; the last column reads "Acquired by Cisco", "NASDAQ: ROKU" or nothing.
- **NEA**: `/portfolio` inlines a schema.org `ItemList` of 923 companies, each with a status line ("Private", "Acquired. Acquired by …", "IPO/Public. NASDAQ: ACAD", "IPO/Acquired. …"). Each company page gives `Organization.url` (695 of 923); older exits have none. Six at a time were all answered. statamic.nea.com and careers.nea.com answer scripts with a Cloudflare challenge.
- **Neo**: a Bubble app framing portal.neo.com/embed/portfolio, a Next.js page streaming 112 companies with `websiteUrl`, `fundingStage` and a one-liner. An exit shows only as an aside in the name ("Graphite (acquired by Cursor)"). Its job board needs a login.
- **Norwest**: nvp.com forwards to norwest.com, whose `/companies/` carries all 490 tiles: `data-status` "active" or "alumni", and an alumnus's line reads "acquired by Shopify", "Nasdaq: FEYE", "NSE: CHOLAFIN", "recapitalized by 65 Equity Partners" or nothing. `/companies.md` has the list without status. Consider board `norwest-venture-partners` at careers.nvp.com includes growth and healthcare holdings.
- **NVentures**: a static `companies.json` beside its `bundle.js`: name, website, industry.
- **Obvious**: fixed page size; "Load More" returns HTML inside JSON. Unexited companies show no status.
- **Radical**: WordPress. The grid shows logos with "Acquired" or "IPO" tags; the REST API (`company`) has no status and keeps two companies the grid hides, so the grid decides who is listed. A website is only on the company page. Getro board 816.
- **Redpoint**: Sanity, 293 companies; the site draws the 237 whose `display` is not false (the rest are old exits). `stage` is the round invested at, so nothing says who exited. Getro board 189.
- **Ribbit**: the companies are an array literal in a script whose hashed name changes every deploy.
- **Salesforce Ventures**: the API omits websites, and a company page links one even when it has none. The API says who exited; only the page's "Status" says how (Acquired, Public, Private, or a buyer's name).
- **Sapphire**: one page of 199 cards; classes give status (`filter__private`, `filter__ma`, `filter__ipo`), two cards carry two and three none. The WordPress API has no websites. Getro board 199.
- **Scale**: a Webflow list, 25 a page, each row with "Current", "IPO", "M&A" or nothing. A website is only on the company page as a "Website" button, missing for most exits. Its Getro board (776) misses most recent investments, lists the firm itself, and spells some names differently ("Honeycomb.io"). System Initiative is left out: systeminit.com no longer resolves, and nothing public says Swamp (swamp-club.com) is the same company.
- **Sequoia**: the site's search index, republished under a new hashed URL every deploy, one entry per page with loose text. A page dates its exits ("IPO 2012" then "Acquired 2014"); the last is the status.
- **South Park Commons**: the JSON a page inlines for its grid. A job names its company's domain and ATS link; a company not hiring shows its website only on its own page. Every status but "Acquired" is a funding stage.
- **Spark**: one Webflow page, `/companies`, of 46 chosen companies with description, website and an exit line ("NYSE: SNAP in 2017"); `.all-companies-collection` holds each once, where the category tabs repeat them. No job board.
- **Threshold**: threshold.vc answers scripts with a Cloudflare challenge (403), so the portfolio is its Consider board (`threshold-ventures`).
- **Thrive**: thrivecap.com names no company, so the portfolio is its Getro board (collection 2105), about a hundred current holdings, which leaves some out. Not readable: the Ethos site's logo list (offline since April 2025), Thrive One (login), 13F filings (public holdings only).
- **Union Square Ventures**: Sanity, 263 companies; `currentStage` "early" or "growth" is active, else "public", "acquired" or "inactive". One document has no name; the website is `website` or the older `url`. Consider board `union-square-ventures`.
- **Y Combinator**: Algolia answers at most 1,000 hits a query and 50 queries a request, so the directory is read in batches. The page's search key expires within two days and is read fresh each run.
- **Zeev**: a Duda site whose homepage carries the portfolio as base64 JSON in a widget's `data-widget-config`: name, website, an `exited` flag, an HTML write-up. Seal's website is DocuSign's post about buying it; Novee's is the template value `www.company.com`. Names carry asides ("Navan (formerly TripActions)").

## Firms checked and not read (December 2026)

The firm's site and its `jobs.`, `careers.` and `talent.` subdomains were tried.

- **Tiger Global**: five pages and an investor login, no company named.
- **Sutter Hill Ventures**: one page with an address (checked again 13 December 2026); every other path is a 404 and no subdomain resolves.
- **Benchmark**: one page with two addresses; every subdomain serves it and every path is a 404.
- **OpenAI Startup Fund**: three news posts, the last from December 2023, naming four companies.
