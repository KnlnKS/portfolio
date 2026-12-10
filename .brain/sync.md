# Sync

`apps/sync` runs as two jobs. `discover` reads every firm's portfolio, finds each company's job board and writes what it found to `companies/`; CI runs it daily and commits the result. `sync` reads the board in every record and writes the snapshot the site serves; CI runs it hourly and deploys.

## One company per domain (`companies.ts`, `url.ts`)

- A company is identified by its domain and carries every investor that lists it. A name that appears on several hosts of one site (roblox.com, corp.roblox.com) is one company, kept under the shortest.
- Slugs are handed out in domain order so they survive membership changes.
- Names are compared loosely (`squash`): "Scale AI" matches "scale.ai" and "ScaleAI".
- Some "websites" are a profile or a placeholder on a host many companies share (LinkedIn, Crunchbase, an app store), or a site builder's template value (domain.com, company.com). Those are not a domain.
- Investors often link a company that was bought to its buyer's website (Siri to apple.com). Taken at face value that would mark the buyer as acquired, so an acquisition or shutdown only counts on a domain that is the company's own.
- When investors disagree about a status, the later one in `STATUSES` wins. A status is null when no investor's site says.
- Acquired and shut-down companies are listed, but without jobs; public ones keep theirs. An acquisition outranks a shutdown because YC marks some acqui-hired startups inactive.
- Many sites say a company exited without saying how ("Exit", "IPO/Acquired", "Exited"). That reads as no status, and a person settles it as the record's `fallback`. In December 2026 each of the 2,495 companies left without one was checked against its site and the news, and 2,486 were given a status that way; nine found nothing to go on.
- An investor is never a portfolio company. Several firms' job boards list the firm itself (Sequoia, Menlo, 8VC, Bain Capital Ventures), so a listing on any investor's own domain is dropped.

## One record per company (`records.ts`, `companies/`)

Every company an investor lists has a record at `companies/<domain>.json`: its name, status, description, investors, board, whether that board was guessed, and the day it was last searched for one. Discovery rewrites all of it each day except `override`, which only a person writes and which wins over anything a site says, `fallback` aside:

- `name` and `status`: what the sites have wrong. The board search matches against the corrected name.
- `fallback`: a status checked by hand for a company no site settles. It gives way as soon as a site says one, since a hand check goes stale: the 2,486 written in December 2026 sat in `status` at first, where a firm reporting a sale later would have been ignored and the company's jobs kept.
- `board`: a board checked by hand, or `null` for a company that has none. Either way the company is never searched.
- `aliases`: other domains the company is listed under, folded into this one. Two domains under one name are one company only when one forwards to the other: in December 2026, 57 of 450 names on the site under several domains were, and the rest were namesakes (Cohere and YC's Cohere, two Warps, two Zeds), so a name alone never merges records. The kept domain is the one they land on, or the company's own when they land on a buyer's site (Segment, Intacct).
- `why`: how it was checked. Required, so the reason stays beside the correction.

A record that does not decode stops the run instead of being dropped, because it may hold a person's work. A company no investor lists any more loses its record unless it has an override; that record stays, with no investors, and is left off the site. Records are written as `JSON.stringify` lays them out and are kept out of the formatter: there are 12,000 of them and the sync rewrites them anyway.

## Websites checked by hand (`overrides.ts`)

`WEBSITES` gives websites for companies whose page on a firm's site names none, grouped by the investor's slug and keyed as its connector keys a company (Scale and Radical by the page's URL). `lookedUp` takes these instead of asking. A website is what a firm's page lacks, not a fact about the company, so it is not kept in a record.

- Scale Venture Partners' pages name no website for six current holdings its Getro board lists under another name ("Honeycomb.io" for "Honeycomb", "Regie" for "Regie.ai"). Without one the site's row was dropped and the board's copy lost the site's status; each is given the domain its board copy carries.
- Untether AI's page on radical.vc names no website.

## Who owns a board (`claims.ts`)

Several companies can resolve to one board: one company listed under two domains, an acquired one whose site points at its buyer, or namesakes. The board goes to the claimant it is named after, preferring one whose own site showed the board, then the one with the most investors. Claimants of the same name whose sites showed it too are that company under another domain and are folded into it. The rest keep their listing, without jobs.

A board that was matched by name (`guessed`) counts for less than one seen on the company's own site.

## Where a job is (`places.ts`, `gazetteer.ts`, `geonames.ts`)

`geonames.ts` downloads the files, `gazetteer.ts` indexes every name and code an area goes by, and `places.ts` reads a location against that index. A fact about the world (a nickname, a renamed city, which names are a city's own) goes in the gazetteer; a rule about how boards write goes in the reader.

Boards write a place however they like: the December 2026 snapshot spelled about 2,000 places 6,128 ways ("San Francisco", "SF Bay Area", "US-CA-San Francisco", "San Francisco, California, United States", "San Francisco HQ"). Each spelling is read against GeoNames and stored as the chain of areas it lies in, so a filter on a country or region finds its cities. 99% of the job-locations that name a place resolve; the rest are company names ("Chariot HQ"), street addresses and time zones, and are dropped.

- GeoNames' `cities1000` (every town over 1,000 people) is downloaded on every sync. `cities5000` misses towns employers list (Devens, MA; Brisbane, CA); `cities500` resolved nothing more.
- The zip writes each file's size after its data, so the size is read from the central directory. `DecompressionStream` rejects any byte past the deflate stream.
- Region codes are postal abbreviations only in the US. Canada's are numbers, hence the province table; no other country's abbreviations showed up often enough to need one.
- A country is labelled by its full name; "UK" is kept only as the suffix after its cities ("London, UK").
- GeoNames lists a city's old and foreign names, and those often belong to another, smaller city: "Waterloo" is Austin's old name, "Menlo Park" Edison's, "Montgomery" Sahiwal's, "Antioch" Antakya's. A city reached by such a name counts a twentieth of its people. At a tenth, "Valence" was Valencia; at a fortieth, "Roma" was Roma, Lesotho and "Newcastle, UK" a town of 7,000. Still read wrong: "Westminster, London" (Westminster, CO) and a bare "León" (Nicaragua).
- GeoNames has no metro areas. "Bay Area" and "Silicon Valley" are read as San Francisco. Manhattan is its own GeoNames city, but is read as New York so picking New York finds it.
- Some boards put the office's street address in the location ("UK: Manchester (1 Oxford St)", "181 Fremont Street"). A place name between a house number and a street word is a street, not a place.
- Some towns are not in GeoNames at all (Starbase, TX). A name before ", <state>" that is not a town there becomes one.
- How a reading is chosen, in order: how many distinct enclosing areas the phrase also names, whether the same area is named twice ("DE-Germany"), the favoured reading (a hand-picked nickname, or the state over the country for a two-letter code), then size. Distinct areas, not mentions: counting mentions put Portland in New York for "New York, NY, Portland, OR".
- What an enclosing area says is limited. A region never says which place a name is: "Los Angeles, Remote - Europe" was Los Angeles, Spain, "Canada, EU" the village of Cañada, Spain. A town that a city of the same name outweighs twentyfold takes only a state or country written right after it, with nothing but noise words between, and not one that also reads as a city: in lists of cities "Boston, New York" was Boston, NY, "Philadelphia, New York" Philadelphia, NY, and in "Remote US, Germany, London" the US made London Ohio's. "Boston, NY" is still Boston, NY. Only cities count as namesakes: "LA" reaches Los Angeles only by its alternate name, and against Laos it lost California's word in "California - LA". Still read wrong: "Nassau County, New York" (Nassau, Bahamas).
- Time zones share codes with places: EST is Estonia's, and ET, CT, PT and MT are Ethiopia, Connecticut, Portugal and Montana. Those codes still say where a city before them is ("Norwalk, CT"), but read as a place only when nothing else in the location is one: "US (EST)" was in Estonia for 39 job-locations and "ET/CT/PT Remote" in three countries for 11, while "Remote - CT" and "Remote - MT" mean the states.
- A city named alone needs 10,000 people. A second unqualified place in one phrase needs 100,000: at 10,000 street addresses and time zones came through as "Street, UK" and "Time, Norway"; at 500,000 "Cardiff, London" lost Cardiff.
- The top of every chain is one of four regions: Americas, Europe, Asia-Pacific, and Middle East & Africa. GeoNames files Israel, the Gulf states and Turkey under Asia, so those are moved by hand. Boards' own regions are read as the nearest of the four: AMER, NAMER and LATAM as Americas, APAC as Asia-Pacific, and EMEA as Europe, where most EMEA jobs sit.
- A city over 100,000 people that shares its state's name is read before the state: Tokyo, Seoul, Mexico City and Tel Aviv are each a GeoNames state as well as a city, and the state, weighing every town in it, won. Read as states they had no city, so the location menu listed Japan without Tokyo.
- A bare name is read against the rest of the company's board. Its places that something pins down (a state beside a city, a name said twice, a nickname, a lone non-city reading) are counted as named. A bare city name then takes the reading the company names; failing that, readings in a country the company names count three times their people. Read alone, "San Mateo" was the larger one in the Philippines for 145 job-locations, "Santa Clara" was in Cuba, and "Cambridge" was in England for Boston companies. Narrowing to a named reading happens only when every reading is a city and only within one phrase: across phrases, "Remote Opportunity - United Kingdom" became Opportunity, WA and "EU" became Eu, France; against states, "Washington" became DC. Same-country readings are not named, or a bare "Portland" would name Portland, OR for a company in Maine. The home weight is a weight, not an order: as an order London became London, OH. Narrowing ignores a city's old and foreign names, or every company that names Austin would read "Waterloo" as Austin; the home weight does not, or "Newcastle, UK" would be a village of 7,000 rather than Newcastle upon Tyne, which GeoNames reaches only by that name. A bare "Waterloo" is Iowa and "Dover" Delaware for companies that name only the US, which fits them: Pomelo Care lists "Dover", "Santa Fe" and "Richmond" beside US states' other capitals. Weighting the company's states instead of its countries measured worse: at three times it lost Dover, DE and San Mateo, CA for companies that name only their country, and at ten times Seattle companies' "Vancouver" became Vancouver, WA. Still read wrong: a bare "San Carlos" is in Venezuela for the one company that never writes "San Carlos, CA" (20 jobs), and "León / Mexico" in Nicaragua, since a slash parts the two.
- One misread spreads across a board, since a place the company names counts for its other locations: Anthropic's "Remote-Friendly, United States" made Friendly, MD a place it names, and Recursion's "Remote Opportunity - United States" did the same for Opportunity, WA. "Friendly" and "opportunity" are noise words, and "EU" and "European Union" are Europe, not Eu, France and Union, NJ.
- Alternate names count only for cities over 100,000 and only in Latin script, which brings in Bangalore, Gurgaon and München without letting small towns' translations collide.

## What is kept between runs (`store.ts`)

JSON files under `apps/sync/.cache`, kept between CI runs in the Actions cache. Discovery and the sync keep separate copies (`discover-*` and `sync-*`): they run at the same time every day, and with one copy whichever saved last threw away what the other had learnt. A missing file reads as empty. A file that exists but does not decode is reported and then read as empty, which makes the run start that piece over.

What a search found lives in the records, not the cache, so losing the cache never sets off a search from nothing: 27 minutes for 12,271 companies, against under two for a run that remembers them.

`remembered` holds answers that cost one request per key and rarely change, such as a company's website on an investor's detail page. Each key is looked up once; a lookup that fails is tried again on the next run, and the run says how many did. A company whose search for a board failed is likewise searched again next run, and counted in a warning at the end.

## Writing the snapshot (`snapshot.ts`)

Job descriptions add up to most of a gigabyte. Shard lines are buffered and appended in batches, so a sync holds a few megabytes of them in memory instead of all of them. Details are written while companies are still being indexed, before claims are settled, so once every line is in each shard is rewritten: records the index does not list are dropped, lines are sorted, and the file is compressed in place.

## Reading other people's sites (`http.ts`)

- Third-party payloads omit or null fields freely, hence `maybe`, which reads a null field as an absent one so nothing past the boundary sees `null`.
- JSON is decoded through a schema so a connector only sees fields it declared.
- `capture` fails with the page's address when a pattern no longer matches, which is how a redesign shows up.
- `paged` fetches page 0, reads the page count off it, then fetches the rest. It rounds the count up, so a source that says how many rows it has is divided by its page size and nothing more.
- `http.ts` knows no particular site. The client the sync runs on is put together in `client.ts`: a browser's user agent, a minute for each attempt, retries, a turn to wait for on the few hosts that count requests, and sending an attempt once more when its caller asked for that. Waiting for a turn is not part of the minute an attempt may take: a search from nothing queues thousands of requests for Greenhouse. `fetchJsonCached` is the one caller that asks, for its revalidations; the client does not read headers to guess.
- Retries have one owner, the client. A connector that retries on its own multiplies them: a request that kept answering 429 was once sent 36 times, not 6.
- A host with no address (`ENOTFOUND`) or a certificate that fails is asked once. Neither changes within the 15 s the retries span, and each such company held a place in the search for those 15 s: 26 of the 2,950 pages a search of 720 companies asked for, a fifth of the time the search spent on company sites. A connection that was reset or refused is still asked six times, and so is a 429 or a 5xx: retrying got 22 of those pages on a later attempt.
- An attempt has a minute to start answering, and its body a minute more. An attempt that timed out is not made again: a host that hangs was otherwise asked six times and cost six minutes where it used to cost one.
