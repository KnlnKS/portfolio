# Sync

`apps/sync` runs as two jobs. `discover` reads every firm's portfolio, finds each company's job board and writes `companies/`; CI runs it daily and commits the result. `sync` reads the board in every record and writes the snapshot; CI runs it hourly and deploys.

## One company per domain (`companies.ts`, `url.ts`)

- A company is its domain and carries every investor that lists it. One name on several hosts of one site (roblox.com, corp.roblox.com) is one company, under the shortest. Slugs are handed out in domain order so they survive membership changes. Names compare loosely (`squash`): "Scale AI" matches "scale.ai" and "ScaleAI".
- Investors keep old domains: 514 of 13,760 homepages forwarded elsewhere, 436 to a domain named like the company (angieslist.com to angi.com). Discovery reads each homepage once, remembers where it lands, and moves the company there when it is a bare `name.tld` that one of its listed names fits (`ownSite`). Subdomains and country sites are not a move: they are a buyer's page (firebase.google.com), a host (recallnet.github.io) or a geo-redirect (rappi.com.mx). A corrected record is not moved, since its override would be left behind; give it `aliases`. A homepage that refuses (any 4xx but 429) is remembered as saying nothing; one that is down or times out is asked again next run. 3,322 of 13,760 gave the sync nothing, mostly bot protection that curl gets past.
- Investors keep old names too (Greylock said Everpure while others said Pure Storage). Where a domain's listed names disagree, the homepage (`og:site_name`, `<title>`) picks the listed name that is one of its parts, earliest first; "(formerly Pure Storage)" names no one, and a name merely inside a part does not count, or Ada would be named by "Canada".
- A profile or placeholder on a shared host (LinkedIn, Crunchbase, an app store) or a template value (domain.com) is not a domain.
- An investor is never a portfolio company. Several firms' boards list the firm itself (Sequoia, Menlo, 8VC, Bain Capital Ventures), so a listing on any investor's domain is dropped.

## Status

- When investors disagree, the later in `STATUSES` (active, public, inactive, acquired) wins, since sites are slow to record an exit. Null means no investor's site says. Acquired outranks inactive because YC marks some acqui-hired startups inactive.
- Acquired and inactive companies are listed without jobs; public ones keep theirs.
- Investors often link a bought company to its buyer's site (Siri to apple.com), so an acquisition or shutdown counts only on a domain that is the company's own.
- A site that says a company exited without saying how gives no status, and a person settles it as the record's `fallback`. Thousands were settled in December 2026 against each company's site and the news. A domain that no longer resolves, is for sale or serves someone else's page, with no news since, reads as inactive; one that only refuses or times out is left alone. Check a quick answer against the domain: of 100 looked at again because the domain disagreed (called active but forwarding elsewhere, called inactive but answering) or the answer was unsure, a second look changed 16.

## One record per company (`records.ts`, `companies/`)

Every company an investor lists has `companies/<domain>.json`: name, status, description and its writer, investors, board, whether that board was guessed, and the day it was last searched. Discovery rewrites all of it daily except `override`, which only a person writes and which wins over any site, `fallback` aside:

- `name`, `status`: what the sites have wrong. The board search uses the corrected name.
- `description`: words checked by hand, for a company the investors still describe by an old name.
- `fallback`: a status for a company no site settles. It yields once a site gives one, since a hand check goes stale and as `status` it would hide a later sale and keep the company's jobs.
- `board`: a board checked by hand, or `null` for none. Either way the company is never searched.
- `aliases`: other domains folded into this one. Two domains under one name are one company only when one forwards to the other: of 450 names on the site under several domains, 57 were, and the rest were namesakes (two Warps, two Zeds). The kept domain is the one they land on, or the company's own when they land on a buyer's (Segment, Intacct).
- `departments`: the board's departments that are the company's own, or `-<department>` for those that are not, so new departments are still read. For boards that also carry other companies' jobs: Current files 94 of 107 jobs under partner accounting firms; Weekday's Workable board files its own five under "Weekday's Internal Team" beside 1,419 of its clients'.
- `why`: how it was checked. Required.

A record that does not decode stops the run, since it may hold a person's work. A company no investor lists loses its record unless it has an override; that record stays, with no investors, off the site. Records are written as `JSON.stringify` lays them out and kept out of the formatter: there are 12,000 and the sync rewrites them anyway.

## Websites checked by hand (`overrides.ts`)

`WEBSITES` gives websites for companies whose page on a firm's site names none, by investor slug, keyed as its connector keys a company (Scale and Radical by page URL). `lookedUp` takes these over the page. A website a firm's page lacks is not a fact about the company, so it is not kept in a record. Scale's pages lack websites for six holdings its Getro board lists under another name ("Honeycomb.io"); without them the site's row was dropped and the board's copy lost its status.

## Who owns a board (`claims.ts`)

Several companies can resolve to one board: one company under two domains, an acquired one pointing at its buyer, or namesakes. The board goes to the claimant it is named after, preferring one whose own site showed it, then the one with most investors. Same-named claimants whose sites showed it are that company under another domain and are folded in. The rest keep their listing without jobs. A `guessed` board counts for less than one seen on the company's site.

## Where a job is (`places.ts`, `gazetteer.ts`, `geonames.ts`)

`geonames.ts` downloads the files, `gazetteer.ts` indexes every name and code an area goes by, and `places.ts` reads a location against it. A fact about the world (a nickname, which names are a city's own) goes in the gazetteer; a rule about how boards write goes in the reader.

Boards spelled about 2,000 places 6,128 ways ("SF Bay Area", "US-CA-San Francisco", "San Francisco HQ"). Each spelling becomes the chain of areas it lies in, so filtering a country finds its cities. 99% of job-locations naming a place resolve; the rest are company names, street addresses and time zones, and are dropped.

### Data

- `cities1000` is downloaded every sync: `cities5000` misses towns employers list (Devens, MA), `cities500` resolved nothing more.
- The zip writes each file's size after its data, so it is read from the central directory. `DecompressionStream` rejects any byte past the deflate stream.
- Region codes are postal abbreviations only in the US; Canada's are numbers, hence the province table.
- A country is labelled by its full name; "UK" is kept only as a city suffix ("London, UK").
- A country's money is column 10 of `countryInfo.txt`. A place answers with the currencies of the countries it lies in, which matches pay to place; a region has none.
- The top of every chain is one of four regions: Americas, Europe, Asia-Pacific, Middle East & Africa. GeoNames files Israel, the Gulf and Turkey under Asia, so those are moved by hand. Boards' regions map to the nearest: AMER, NAMER, LATAM to Americas, APAC to Asia-Pacific, EMEA to Europe, where most EMEA jobs sit.
- GeoNames has no metros: "Bay Area" and "Silicon Valley" read as San Francisco, and Manhattan as New York.
- Alternate names count only for cities over 100,000 and only in Latin script (Bangalore, Gurgaon, München), so small towns' translations do not collide.

### Reading a phrase

- Readings rank by how many distinct enclosing areas the phrase also names, then whether an area is named twice ("DE-Germany"), then the favoured reading (a nickname, the state over the country for a two-letter code, or the one an address picks), then size. Distinct areas, not mentions: mentions put Portland in New York for "New York, NY, Portland, OR".
- A city reached by an old or foreign name, which often belongs to a smaller city ("Waterloo" is Austin's old name, "Menlo Park" Edison's), counts a twentieth of its people. At a tenth "Valence" was Valencia; at a fortieth "Roma" was Roma, Lesotho.
- A region never picks a place: "Los Angeles, Remote - Europe" was Los Angeles, Spain. A town that a same-named city outweighs twentyfold takes only a state or country written right after it, with only noise words between, and not one that also reads as a city: otherwise "Boston, New York" was Boston, NY, and "Remote US, Germany, London" put London in Ohio. Only cities count as namesakes.
- A city alone needs 10,000 people, a second unqualified place in one phrase 100,000: at 10,000, "Street, UK" and "Time, Norway" came through; at 500,000 "Cardiff, London" lost Cardiff.
- A city over 100,000 that shares its state's name (Tokyo, Seoul, Mexico City, Tel Aviv) is read before the state, or the menu listed Japan without Tokyo.
- Time-zone codes are also places (EST Estonia; ET, CT, PT, MT Ethiopia, Connecticut, Portugal, Montana). They still qualify a city before them ("Norwalk, CT") but read as a place only when nothing else in the location is one: "US (EST)" was Estonia for 39 job-locations.
- A place between a house number and a street word is a street ("181 Fremont Street").
- A name before ", <state>" is the gazetteer's town there when it has one, even one its state outranks ("Alexandria, Virginia"), and otherwise becomes a town (Starbase, TX).
- Noise words ("Friendly", "opportunity") and "EU"/"European Union" as Europe stop misreads that spread across a board: Anthropic's "Remote-Friendly, United States" made Friendly, MD a place it names.
- Still read wrong: "Westminster, London" (Colorado), a bare "León" (Nicaragua), "Nassau County, New York" (Bahamas), a bare "San Carlos" for one company (Venezuela).

### The rest of the board

A bare name is read against the company's other locations. Places something pins down (a state beside a city, a name said twice, a nickname, a lone non-city reading) count as named; a bare city takes the reading the company names, else readings in a country the company names count three times their people. Alone, "San Mateo" was in the Philippines for 145 job-locations and "Cambridge" in England for Boston companies.

- Narrowing to a named reading happens only when every reading is a city and only within one phrase: across phrases "Remote Opportunity - United Kingdom" became Opportunity, WA; against states, "Washington" became DC.
- Same-country readings are not named, or "Portland" would name Oregon for a company in Maine. The home weight is a weight, not an order: as an order, London became London, OH.
- Narrowing ignores old and foreign names (or "Waterloo" would be Austin); the home weight uses them (or "Newcastle, UK" would be a village rather than Newcastle upon Tyne).
- Weighting states instead of countries measured worse: at three times it lost Dover, DE and San Mateo, CA; at ten, Seattle companies' "Vancouver" became Washington's.

### Addresses

Ashby sends a postal address with every location (48,039 of 49,647). The name is still what is read, since the address is as often the office a remote job reports to: read as one phrase it changed 4,136 of 34,800 jobs, mostly for the worse. Instead it picks among the name's readings: those in its state (its country, when it names neither town nor state) or enclosing it become the only and favoured ones. That changed 470 jobs: Etched's 105 in "San Jose" left Costa Rica, and towns too small to guess were found (Ebene, Winnersh).

- Only its own state: a country-wide address read "China" as China, ME.
- A town a namesake outweighs twentyfold is picked only by an address naming it, or "London" at a US address is London, OH.
- Only among the readings the name's own words back most: counting the address as another enclosing area read "Manchester, NJ" at a New Hampshire address as Manchester, NH.
- A reading enclosing the address stays beside the one inside it, or "Brooklyn, New York" lost its state (62 jobs). A favoured reading there ("New York" the city) is kept over the state.
- Each part of an address is kept once: city-states and careless boards send town and state as one word, and a name said twice would count as pinned down.
- Lever's one `country` per posting changed 19 of 5,523 jobs, four for the better; Greenhouse's `offices` are not a job's locations one for one and changed 77, as many for the worse. Neither is read.

## What is kept between runs (`store.ts`)

JSON files under `apps/sync/.cache`, kept in the Actions cache. Discovery and the sync keep separate copies (`discover-*`, `sync-*`): they overlap, and with one copy whichever saved last threw away what the other had learnt. A missing file reads as empty; one that does not decode is reported and read as empty, so that piece starts over.

What a search found lives in the records, not the cache, so losing the cache never starts a search from nothing (27 minutes for 12,271 companies, against under two).

`remembered` holds answers that cost a request per key and rarely change, such as a website on an investor's detail page. A failed lookup is tried again next run and counted. A failed board search is likewise retried next run and counted in a closing warning.

## Writing the snapshot (`snapshot.ts`)

Job descriptions add up to most of a gigabyte, so shard lines are appended in batches, holding a few megabytes. Details are written before claims are settled, so afterwards each shard is rewritten: unlisted records dropped, lines sorted, the file compressed in place.

## Reading other people's sites (`http.ts`, `client.ts`)

- Third-party payloads omit or null fields freely; `maybe` reads null as absent so nothing past the boundary sees `null`. A connector sees only the fields its schema declares.
- `capture` fails with the page's address when a pattern stops matching, which is how a redesign shows.
- `paged` fetches page 0, reads the page count, then the rest, rounding the count up.
- `http.ts` knows no particular site. `client.ts` builds the client: a browser user agent, retries, host pacing, and sending an attempt once more when its caller asks (only `fetchJsonCached`, for revalidations).
- Retries have one owner, the client. A connector retrying on its own multiplies them: one request was sent 36 times, not 6.
- `ENOTFOUND` and certificate failures are asked once: neither changes within the 15 s retries span, and those companies held 26 of 2,950 search slots, a fifth of the time spent on company sites. Resets, refusals, 429s and 5xx are asked six times; retrying got 22 of those pages.
- An attempt has a minute to start answering and a minute more for its body, not counting the wait for its host's turn. A timed-out attempt is not repeated: a hanging host cost six minutes where it now costs one.
