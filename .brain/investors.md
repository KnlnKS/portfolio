# Investor sites

## The record (`connector.ts`)

- A company's domain is its identity, so one without a website is not indexed. An absent `status` means the site says nothing, not "private".
- A firm whose site is down keeps its companies: discovery rebuilds its list from the records naming it. A cached copy of the last list, once used instead, stopped decoding and unlisted 610 of Insight's companies.
- A firm whose page has changed fails the run, after every record is written; one that is down or refuses only warns. Of the connector failures in the 14 discovery runs to 23 December 2026, all but one firm's were timeouts and refusals that were gone the next day. The other, South Park Commons, changed its page and went unread for six days of green runs.
- `exitIn` reads prose: a purchase anywhere in it is acquired, even beside a ticker ("NASDAQ: POSH; later acquired by Naver"). A stake sale ("Majority stake sold to EQT") is no status, since buyouts often leave the company hiring (Egnyte). Prose never feeds a status field: an acquired company is never asked for jobs, so a stray word would drop them silently.
- A word saying a company exited but not how ("Exit", "IPO/Acquired") is no status; a person settles it in the record.

## Sites and job boards together

A firm's hosted board (Getro or Consider) covers more companies and gives websites but says nothing of exits; its site says who exited but often gives names alone. `withBoard` reads both and lists a company once: kept apart, the two copies became 305 duplicate companies wherever their websites differed (alasco.de and alasco.com). A firm read from its board alone has no statuses, and an exited company silently leaves it.

## Descriptions (`companies.ts`)

`DESCRIBED_BEST_BY` ranks sources by a December 2026 audit of the same companies across every firm. Best is one neutral sentence of 90 to 150 characters; under 40 is a slogan ("Belong Anywhere"), over 200 adds news that goes stale. Board copy is the board's: Getro shares one accurate but long text across firms, and Consider serves the company's own first-person careers page, so both rank below every firm's words, with the homepage meta description between. Before homepages were read, about 6,200 of 13,760 companies had no description that fit.

## Hosts several firms share

- **Getro**: the server fixes the page size, whatever `hitsPerPage` asks.
- **Consider**: every board is one service (a CNAME of boards.consider.com) that answers ten requests at once per address and refuses the eleventh with a 405, so all boards share eight turns. Its search answers only a session that loaded the board page (412 otherwise). That page is `/companies`: `/jobs` forwards to the firm's own site on Paradigm's board, and every other board answers both (December 2026). Walking every job for ATS hints took 43 s for Lightspeed, so `considerHints` asks for one company's jobs only when it is searched for a board.
- **WordPress**: the page after an exactly full last page is a 400, not an empty list.
- **Webflow**: the page parameter is named by a list-specific id, so "next" links are followed, not built.
- **Next.js**: App Router data arrives as `self.__next_f.push` chunks; rendered elements are lists too, so `nextList` passes over lists holding anything but objects.

## Firm by firm

Only what a connector cannot show.

- **a16z**: an exited company may still read "Active".
- **Accel**: "Current status" is unset for some companies still running.
- **Atomico** returns HTTP 429 to the default client. Its [directory](https://atomico.com/partners) grows cumulatively with each page. On 30 December 2026, the first and fourth pages held 40 and 132 entries respectively, including 49 exits. An exit does not say how the company left.
- **Bain Capital Ventures**: more companies load through a server action whose id changes every deploy. Its board is all of Bain Capital's; private equity holdings are tagged `bain-pe` and left out, and asking for `bain-ventures` alone returns one company.
- **Battery**: websites appear only on company pages. The site answers about 40 pages a minute, then a Cloudflare 429; at 36 a minute all 100 were answered, so it is asked every 1.65 s. Its robots.txt asks a 600 s crawl delay (a day and a half a run), which is not kept.
- **Bedrock**: companies are named only by logo alt text; Bitcoin is listed and is not a company. The site names five companies in all (December 2026).
- **Benchmark**, **Tiger Global**: neither names a company on its site or its `jobs.`, `careers.` and `talent.` subdomains, so both are lists made by hand on 24 December 2026, partial and dated: a new deal shows only when someone adds it. A company is on one because it says so itself (its job ads, site or press releases) or because an SEC filing does: a Form D naming a partner as director while at the firm, or an S-1 or F-1 listing the firm's funds as holders. No aggregator was used. Companies sold or shut were left out unless another firm here lists them. PR Newswire's robots.txt closes its search, so releases were found by web search. A partner's filings follow the person: Fixel's are Tiger's only before 2020, and Puttagunta's before 2018 are NEA's.
- **BOND**: `investments_kp` lists the partners' earlier Kleiner deals, which BOND did not make.
- **CapitalG**: only exits (and new deals) carry a badge, so a company without one is held; companies bought out since (Coupa, New Relic, Ping Identity) carry none either.
- **Cisco Investments**: "exit" covers sales and listings alike, and Anthropic and Dremio carry it too, so it is no status. The page marks 36 entries as funds and files three more (Capnamic, Monk's Hill, Walden) as companies. Four company pages write their link as `https://%20www…` and others link nothing; those websites are checked by hand (December 2026).
- **Coatue**, **Insight**, **Kleiner Perkins**: their only non-active status ("Exit", "Prior Investment", "Prior") covers IPOs and sales alike, so it is no status.
- **Contrary**: Prismic holds 42 `portco` documents, and the `investments` list (48 rows) leaves out any company that has not agreed to be named (December 2026).
- **CRV**: jobs.crv.com points at a Consider board that is gone.
- **Dragonfly** links to a [Getro job board](https://jobs.dragonfly.com/companies) that lists individual companies. On 30 December 2026 it listed 154 employers, 60 unmatched by name or domain in the 112 CMS rows. The Gem talent page is separate.
- **Emergence**: a company's grid card is its logo alone, so its name and status come from its page, which links no website. Websites come from the Getro board, paired by name, or are checked by hand where the board spells a name otherwise or omits an exit. Bolt is StackBlitz (Bolt.new); the OpenAI Deployment Company is OpenAI's and has no site of its own, so it is not indexed.
- **First Round**: its Consider board forwards to a sign-in, but the page still carries the session the search accepts without an account (December 2026). If that closes, the firm reads as down.
- **FirstMark** blocks the sync client with HTTP 403. On 30 December 2026 its [directory](https://firstmark.com/portfolio/) listed 158 companies including 43 acquisition or exchange labels. Eight profile links pointed to a buyer, an article or an unrelated business. Refresh the checked list from the directory and the Visit links on the individual profiles. The [hiring board](https://jobs.firstmark.com/companies) updates independently.
- **Founders Fund**: WordPress holds 64 companies; the three without a website link are not indexed (December 2026).
- **General Atlantic**: an exit year of 1970 means it still holds the company. A later year says General Atlantic left, not how, so it is no status, and a held company may be public (ATOSS, Alkami, Riskified); those with a job board were set by hand in December 2026. The REST API has no websites; the listing pages do. Some exits link to the buyer (Torex to Oracle, Patni to Capgemini).
- **GV**: `acquiredBy` may name the company's own purchase ("NASDAQ: RVMD, Acquired EQRx 2023"), which `gvStatus` sets aside, or a buyer with no verb, which is no status.
- **ICONIQ**, **Initialized**: some sold companies link to their buyer.
- **Index**: the slot after a name mixes tickers, acquirers and former names, so only a ticker is trusted.
- **Intel Capital**: a company's website and words come only from the `portfolio_modal` admin-ajax call, which answers "Direct access not allowed" with a 200 unless it carries both the `X-Requested-With` and `Referer` its page script sends. The portfolio lists only current holdings.
- **Insight**: the server fixes 12 a page, about 160 requests a run. Cloudflare answers bursts with a 429 and refuses everything for about ten minutes; one request every 1.5 s got all 170. Responses are JSON encoded inside a JSON string, and `/wp-json/` answers with a page asking automated tools to stop.
- **M12**: `stage-exited` means M12 left, not that the company did. Of the 30 checked in December 2026, 18 were sold (SGNL, Moondream, Arize, Guardrails, Wallaroo, Split, Prevedere, NextBillion.ai, HYAS, GroundTruth, Fordefi, Evisort; for parts, Tact.ai, Nautilus Labs, Hazy, Directly, CognitiveScale, CodeSee), 3 closed (Voodle, CNEX Labs, Bytewax), 7 run on (Webee, RapidSOS, Pickit, Mental Canvas, MedMe, env zero, Aqua) and Scuba and Artificial went quiet. Fourteen posts have no stage. The REST API has no websites; the grid's pages do.
- **Matrix**: most exits link to a news story or the buyer, so 50 of the 147 listed are dropped (December 2026). A company with no mark is held, though Hashboard was sold in 2025, and "IPO" stays after a later sale (Markforged).
- **Menlo** publishes [328 WordPress posts](https://menlovc.com/wp-json/wp/v2/portfolios) for the 253 companies in its [directory](https://menlovc.com/portfolio.md) and 75 additional profiles as of 30 December 2026. Those extra pages carry `noindex` and are absent from the sitemap. They contain 57 website links and 43 IPO or acquisition milestones. A burst of profile requests got HTTP 429 after 53 pages. Spacing requests 1.2 seconds apart returned all 75.
- **NEA**: statamic.nea.com and careers.nea.com answer scripts with a Cloudflare challenge. Its list files a SPAC listing or reverse merger under "IPO/Acquired", the shell named as the buyer ("Acquired by Social Capital Hedosophia II" for Opendoor), the same words as a later sale (3Com, Tableau). Of its 83 such entries, Opendoor, Wheels Up and Korro Bio were still listed under their own names in December 2026; they are set by hand.
- **Neo**: its job board needs a login.
- **Paradigm**: any page is also served as Markdown at its address plus `.md`, which gives every website; the HTML links some companies to a page of its own. It says nothing of how a company stands, but leaves out those it wrote off. `stage` in its page data is the round invested at.
- **Qualcomm Ventures**: a company's website is the address printed under its name. The editor turned letters inside some addresses into links to ring.com and zoom.us, so those two are never taken. Two posts carry two statuses, 16 of 256 have no website, and a post without a description sends `yoast_head_json` as an empty list (December 2026).
- **Radical**: the REST API keeps two companies the grid hides, so the grid decides who is listed.
- **Redpoint**: the site hides 56 old exits (`display: false`), and `stage` is the round invested at, so nothing says who exited.
- **Ribbit**, **Sequoia**: the data's URL is hashed and changes every deploy.
- **Salesforce Ventures**: a company page links a website even when it has none. The class list's `company_status` lags the page's Status (The Browser Company still `active` after Atlassian bought it, December 2026), so the page decides.
- **Scale**: System Initiative is left out: systeminit.com no longer resolves, and nothing public says Swamp is the same company.
- **South Park Commons**: since 26 December 2026 the jobs page draws a few jobs and loads the rest from `/jobs-data.json`. Since 18 December 2026 the list gives a company's stage as a number, `stageRank`, where it gave a word. 8 is acquired: all 17 companies an archived page calls Acquired have it, as do Tezi, Lica and Convogo, bought in 2026, and Flowstate, whose sale nothing else reports. 9 is Meesho alone, which is public, and one case is too few to read. The rest are funding stages, and companies that shut down keep theirs (Rooted, Partyhat, Blackwing), so they are no status.
- **Spark**: the "all companies" list names 46, and the sector lists below it repeat them (December 2026).
- **Threshold** returns HTTP 403 to the default client. The [full portfolio](https://threshold.vc/portfolio) has 91 cards including 23 exits, but the Exits tab shows only 11. The mobile layout repeats the status. Vera Health’s link contains its description and Yammer’s URL has a malformed host.
- **Thrive**: thrivecap.com names no company; read from its Getro board, which leaves some holdings out. Ethos went offline in April 2025, Thrive One needs a login, and 13F filings list only public holdings.
- **Y Combinator**: Algolia answers at most 1,000 hits a query and 50 queries a request; the page's search key expires within two days. Its "Acquired" names no buyer, and in December 2026 six companies it so marks had no sale a search could find and were still shipping (Gem, Rutter, Courier, Doppler, Axoni, Coursedog); a private-equity stake may be what it counts. Its word still stands: it marks 763 recorded companies acquired, 625 on its word alone, and 12 were corrected by hand.
- **Zeev**: Seal's website is DocuSign's post about buying it, Novee's the template `www.company.com`.

## Firms checked and not read (December 2026)

Sutter Hill Ventures names no company on its site or its `jobs.`, `careers.` and `talent.` subdomains. The OpenAI Startup Fund names four, in news posts last updated December 2023.
