# Sync

## One company per domain (`companies.ts`, `url.ts`)

- Investors keep old domains: 514 of 13,760 homepages forwarded elsewhere, 436 to a domain named like the company. So a company moves to where its homepage lands when that is a bare `name.tld` one of its names fits. Subdomains and country sites are not a move: they are a buyer's page (firebase.google.com), a host (recallnet.github.io) or a geo-redirect (rappi.com.mx). A bracket in a listed name is a note. Of the 82 recorded in December 2026, about 30 gave a former name ("Upwork (formerly oDesk)", "Chargify (Is Now Maxio)"), which counts as one more name; the rest named a buyer, an abbreviation or an exit. Bain Capital Ventures writes "Tecton (Databricks)" and "SendGrid (acquired by Twilio in 2018)": read whole as names, they moved each bought company into its buyer, Databricks and Twilio became acquired, and each took its startup's investors. 3,322 homepages gave the sync nothing, mostly bot protection.
- Investors keep old names too, and which one won depended on which firm was read first. The homepage's `og:site_name` and `<title>` pick among the listed names; a name only inside a part does not count, or Ada would be named by "Canada".
- Several firms' boards list the firm itself, so a listing on any investor's domain is dropped.

## Status

- When investors disagree the later of private, public, inactive, acquired wins, since sites are slow to record exits. Acquired outranks inactive because YC marks some acqui-hired startups inactive.
- Firms record an IPO and never the take-private or sale after it: 22 of the 203 public companies hiring in December 2026 had left the market, 13 taken private and still hiring on their own (Anaplan, Coupa, Couchbase), 8 bought (Zynga, One Medical, Despegar). Each is set by hand.
- Investors often link a bought company to its buyer's site (Siri to apple.com), so an exit counts only on the company's own domain. A sale a person recorded on such a domain keeps the record, but it is never searched for a board: iPierian at bms.com and Digital Surgery at medtronic.com took boards named after those domains, 1,215 of their buyers' jobs between them. Four bought companies whose own domain is not named like them (C1, Galvanize Therapeutics, Nitro, Sleep Number) have their board set by hand.
- A company no investor labels is not listed until a person records a `fallback`: Intel Capital, Khosla, Dragonfly, FirstMark and M12 say nothing of how a company stands. Of the 363 unlabelled in December 2026, 86 with a board, a hand check found 302 private, 38 acquired, 18 shut down and 5 public; 7 had moved to another domain. Discovery names each one that has a board: seven had stayed hidden with 386 jobs, OneOncology's 161 among them. Each verdict was first read off the company's site and then searched for a sale, a listing or a closure: the search changed 4 of the 363 (a merger, a sale and an acqui-hire a site did not mention, and one site that answered nothing), so a live site is right about 99 times in 100. "Acquired" means bought, whatever the buyer did next; "shut down" means closed with no buyer.
- Settling a `fallback` by hand: a domain that no longer resolves, is for sale or serves someone else's page, with no news since, reads as inactive; one that only refuses or times out is left alone. Check a quick answer against the domain: of 100 rechecked, a second look changed 16.
- A dead homepage is weak evidence of closure. Of 265 companies shown as open whose homepage gave no answer, a search found 30 sold, 33 shut and 24 alive at another domain; 142 had no news either way and keep their investors' status.

## Records (`records.ts`, `companies/`)

- `fallback` yields once a site gives a status: kept as `status`, a hand check would hide a later sale and keep the company's jobs.
- `notBackedBy` exists because firms list a bought company at its buyer's site without saying it was sold: ICONIQ's Twistlock and Accel's Demisto (whose own domain forwards there) at Palo Alto Networks, Kleiner Perkins' Cerent at Cisco. No rule on names tells these from a rename: of 39 credits in December 2026 under a name unlike the site's, 30 were right (Square at block.xyz, Captions at mirage.app).
- Two domains under one name are one company (`aliases`) only when one forwards to the other: of 450 names under several domains, 57 did, and the rest were namesakes.
- `departments` exists for boards carrying others' jobs: Current files 94 of 107 under partner firms, and Weekday's five own jobs sat beside 1,419 of its clients', making it the fourth-most-hiring company on the site.
- `slug` exists because names are shared: 114 names among 243 companies with a board (December 2026). The sync used to work out every address afresh, in order of domain, so recording Cisco Investments' companies gave Arcade's page to a namesake and moved Positron's when its name lost a word.
- A board shared by many companies with a department for each (Pear VC's Ashby board, 110 jobs) was claimed by seven and given to none, since it is named after no claimant. Companies whose records name different `departments` do not contest it.
- Namesakes contest a board by whose site its jobs link to before who has more investors: Tempo the energy company lost its board to Tempo the home gym, whose careers page still links it.
- A record that does not decode stops the run, since it may hold a person's work. Records are kept out of the formatter: there are 12,000 and the sync rewrites them anyway.

## Where a job is (`places.ts`, `gazetteer.ts`)

Boards spelled about 2,000 places 6,128 ways; 99% of job-locations naming a place resolve against GeoNames.

- `cities1000`: `cities5000` misses towns employers list (Devens, MA), `cities500` adds nothing.
- The zip writes sizes after the data, so they are read from the central directory; `DecompressionStream` rejects any byte past the deflate stream.
- GeoNames files Israel, the Gulf and Turkey under Asia; they are moved to Middle East & Africa by hand. EMEA reads as Europe, where most EMEA jobs sit.
- GeoNames' old and foreign names often belong to a smaller city ("Waterloo" is Austin's old name), so a city reached by one counts a twentieth of its people: at a tenth "Valence" was Valencia, at a fortieth "Roma" was Lesotho's. Alternate names count only for cities over 100,000, in Latin script.
- A city alone needs 10,000 people and a second unqualified place in one phrase 100,000: lower let street names and time zones through, higher lost Cardiff in "Cardiff, London".
- Readings rank by distinct enclosing areas named, not mentions: mentions put Portland in New York for "New York, NY, Portland, OR".
- Time-zone codes are also places (CT, MT, PT), so they read as a place only when nothing else in the location is one. EST is never Estonia: all nine jobs naming it meant the hour.
- A bare name takes the reading the company's other locations name, else readings in its countries count three times: alone, "San Mateo" was in the Philippines for 145 job-locations. A city the snapshot's jobs name outright ten times or more, the company's own among them, counts three times again, so The Boring Company's "Bastrop" (47 jobs) is Bastrop, TX, not the larger Bastrop, LA; but not over a namesake in the company's own countries when it lies outside them. A name that is also a region or country takes no count: counting it put 32 US "West Coast" job-locations in New Zealand's West Coast. Boards name both Wallingfords outright and Dexory names the UK and the US, so its bare "Wallingford" still reads as Connecticut's larger one. Weighting states instead lost Dover, DE at three times and made Seattle's "Vancouver" Washington's at ten. Narrowing across phrases turned "Remote Opportunity - United Kingdom" into Opportunity, WA, so it stays within one.
- Clara writes "Bogota / DC / Colombia": city, state code, country. The code read as the District of Columbia for 28 jobs, so a code between a city and a country is dropped unless it is one people write for a country (US, UK, UAE, GB): "Curitiba / PR / Brazil" was in Puerto Rico too.
- Symbotic writes the country before the town with no comma ("USA Manchester, PA"), which read as Manchester in the UK beside Pennsylvania. A town may follow its own country's name, so it is now that state's: ten jobs moved, all to the town written.
- Marathon, Sunrun and Microchip write the state first ("VA-Dublin", "MA, Canton"), which read as Virginia and Ireland. A two-letter state code opening a location is read after the rest of it, as if written "Dublin, VA".
- A second place that is part of a longer name nobody can read is not one: "Pune (Gera Commerzone)" is not Gera, "Blue Nile Boca Raton, FL" not Sudan, "East Cheyenne Mountain Blvd" not Cheyenne. Likewise a country's code inside a longer name ("Bangalore IT/BT Park", "LV 23") or after another place ("Cape Town, SA"). With the state codes this took a wrong place off about 200 jobs (December 2026).
- "Richmond, CA" and "Ontario, CA" are California's: a code that is both a state's and a country's is the state when the town is in both.
- "North America" and AMER are the United States and Canada, so a filter on either finds the 225 jobs that say so. "Americas" stays a region.
- GCash's "NCR - WGC" is Manila's National Capital Region, 139 jobs.
- A title saying where its holder sits ("Madrid based", "Relocation to Budapest") outranks the board's location, which names the market: 125 jobs, 57 of them Fever's. A board's place inside the title's stays.
- PayPay's and Good Job Games' boards name no place at all, so their records give one (`override.place`).
- A code beside a country named in full is a part of that country or nothing: "Amsterdam, NH, Netherlands" had put 15 jobs in New Hampshire too, and "Chennai, TN, India" others in Tennessee. Australia's states are read by code, but only beside Australia, since WA and SA are Washington and Saudi Arabia first.
- "San Jose" alone is California's. Costa Rica's city and province share the name and back each other, which outweighed three times the people and moved 204 jobs.
- A posting that names no place at all takes the United States when its text says it hires only there ("must be based in the US", "authorized to work in the United States"), and not when another country follows or the sentence is about pay for some candidates. That placed 238 of 2,072; pay in dollars was too weak a sign.
- Ashby's postal address is as often the office a remote job reports to, so it only picks among the name's readings, and only within its own state: read as part of the name it changed 4,136 of 34,800 jobs, mostly for the worse; as a picker it fixed 470. Lever's `country` and Greenhouse's `offices`, read for every posting, did as much harm as good. So `country` only picks among the name's readings, and only for a posting naming one location: it fixed 14 of 15 jobs it changed (Gopuff's "Richmond, CA", SonarSource's "Alexandria"). A name with no reading in that country is dropped, not kept: "Gera Commerzone" in Pune is not Gera, Germany. Lever gives one country to a posting whose one name lists several places ("London or Paris"), so there it is not used. Where no name says where, the address is all there is ("Acme HQ", "TLV"), so it is read then, for its country alone when the name says remote: that placed 1,156 of the 1,472 Ashby jobs that had none. `offices` are read only beside a location naming nothing but a workplace ("Hybrid", "Distributed", "In-Office"): that placed 549 of Cloudflare's 552 jobs, which had none (December 2026).

## Cache (`store.ts`)

- Discovery and the sync keep separate copies: they overlap, and with one copy whichever saved last threw away what the other learnt.
- What a search found lives in the records, so losing the cache never starts a search from nothing (27 minutes, against under two).
- A board's answer is kept as its schema decoded it, which is 1.34 to 2.4 times smaller than the raw answer (n8n's Ashby board 1.15 MB against 1.91 MB, December 2026), so the file records the schema's shape and a schema that reads more fields fetches it again. Naming the file after the shape instead left every older shape's file behind: one worktree's cache reached 7,626 files and 2.0 GB, against 3,387 and 832 MB.
- Homepages are read again after 30 days, a thirtieth of them a run: kept forever, an early read outlived the site. dragonfly.xyz stayed a Dragonfly portfolio company after it began forwarding to the firm's own dragonfly.com, and a homepage that once refused a script was never asked again.

## A board that does not answer (`last-read.ts`)

- Gem's API answered every board with a 503 from 18:07 UTC on 24 December 2026. The sync read that as 107 boards with no jobs: 97 companies and about 1,250 jobs left the site, their pages answered 404 with `noindex`, and the run was green. So a board's last jobs are shown until it is gone, for a week at most.
- One board failing says little: in the 59 syncs before it, two Workday boards refused every time and one HiBob board once. Most of a system failing at once is an outage or a changed API, so that fails the run, after the deploy.
- Greenhouse, Ashby, Lever and Workday keep their own last answers. Keeping their postings as well would store most of the cache (870 MB of answers) twice.
- Five syncs in a row, from 05:07 to 09:07 UTC on 25 December 2026, read every board they named within 286 s (198 to 223 s in twelve healthy runs), then logged nothing until the step's 45 minutes ran out, and deployed nothing. Which boards were stuck, and on what, is not known. So a board is given up on after 90 s, over the minute a refusal pauses Greenhouse for, and Workday's after 12 minutes, since a large one is read a detail at a time and keeps what it finished.
- With nothing cached but Workday's boards, all were read in time: half within 0.1 s, all but two within 21 s. The two were Dover's, at 33 and 49 s, which answers 429 when many of its jobs are asked for at once; with its jobs cached it is not asked (December 2026).
- An Effect timeout asks its work to stop and waits for the cleanup, so work whose cleanup is stuck outlives it. Neither Workday's 12 minutes nor a request's 60 s logged anything in those runs. A board is therefore read in a detached fiber, which has 5 s to save what it read when it is late and is then left behind.

## Logos (`logos.ts`)

Measured on 200 domains in December 2026, of which Google had no icon for 10. The first full run asked for 4,125 icons, found none for 57 and wrote 4,070 logos, 569 B each on average (2.3 MB), within the three minutes the sync already took.

- Google is asked for 64px, the most a row draws at 2x: shrinking its 128px icon gave 1,205 B a logo against 703 B, and a fifth of domains have no icon that large anyway.
- Each icon is encoded lossy and lossless and the smaller kept. Lossy alone averaged 935 B, more than Google's own PNG (843 B). An icon under 64px is not enlarged, since the browser scales it as well.
- Google answers 404 for a domain it has no icon for: 57 of 4,125 in December 2026. A logo drawn by hand for such a domain goes in `apps/sync/logos/`, already the 64px WebP the site serves, and Google is never asked for it. Encoding 56 hand-drawn files on every sync took 7 s, which timed out the test under the gate.
- Where a site had no square icon, the hand-drawn logo came from its YC or investor page, or its header: the symbol beside the wordmark where there is one, otherwise the wordmark's first letter on the brand's own background.
- Google can have an icon for `www.` and none for the bare domain (paloaltonetworks.com, computedesk.com, foundation-industries.com, zensors.com), so `www.` is asked second.
- Google can answer 404 for a domain it has an icon for, and the answer changes from one request to the next: asked ten times, with and without `www.`, it gave Endurance Energy's twice, Qualys's and Limbic's once and airSlate's never, though each had one the same day (December 2026). So a miss is not remembered, and is asked again next run. The first run that asked for every icon again missed 2, the second 4 of 4,521, and the run after found 1 of those 4. The other three are kept in `apps/sync/logos/`, as Google last gave them.
- Google serves some sites' icon for dark pages, white on transparent, which cannot be seen on the site's white. Drawn over white, 11 of 4,528 logos were blank in December 2026 (Cradle, Glydways, Overland AI, Q-CTRL, Stack AI and six more), GOAT's was solid black and Vetcove's nearly white; all are drawn by hand. Achira's flat orange square is its own icon. sharp's `stats()` reads the input, not the flattened image, so it cannot find these.

## Fetching (`http.ts`, `client.ts`)

- Retries have one owner, the client: a connector retrying on its own sent one request 36 times, not 6.
- `ENOTFOUND` and certificate failures are asked once: neither changes within the 15 s retries span, and they held a fifth of the search's time on company sites. Resets, 429s and 5xx are retried, which recovered 22 pages.
- A timed-out attempt is not repeated: a hanging host cost six minutes.
- Node resolves every hostname on libuv's thread pool, four threads by default, so 256 companies at once queued behind DNS: 14,253 of 14,514 homepages timed out in CI, and the discover job took 42 to 59 minutes. The start script sets `UV_THREADPOOL_SIZE=128`: 3,000 homepages took 30 s, a median of 0.6 s against 10.7 s; 64 was as fast, 256 and 1024 timed out more.
