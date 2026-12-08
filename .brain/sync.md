# Sync

`apps/sync` reads every firm's portfolio, finds each company's job board, and writes the snapshot the site serves.

## One company per domain (`companies.ts`, `url.ts`)

- A company is identified by its domain and carries every investor that lists it. A name that appears on several hosts of one site (roblox.com, corp.roblox.com) is one company, kept under the shortest.
- Slugs are handed out in domain order so they survive membership changes.
- Names are compared loosely (`squash`): "Scale AI" matches "scale.ai" and "ScaleAI".
- Some "websites" are a profile or a placeholder on a host many companies share (LinkedIn, Crunchbase, an app store). Those are not a domain.
- Investors often link a company that was bought to its buyer's website (Siri to apple.com). Taken at face value that would mark the buyer as acquired, so an exit only counts on a domain that is the company's own.
- When investors disagree about a status, the later one in `STATUSES` wins. A status is null when no investor's site says.
- Acquired and shut-down companies are listed, but without jobs.
- An investor is never a portfolio company. Several firms' job boards list the firm itself (Sequoia, Menlo, 8VC, Bain Capital Ventures), so a listing on any investor's own domain is dropped.

## Corrections made by hand (`overrides.ts`)

Each was checked by hand, and is keyed by the domain a company is listed under.

- `ALIASES`: other domains a company is listed under, folded into its main one.
  - interaction.co is Poke. General Catalyst lists The Interaction Company of California, which makes Poke, as a second company.
- `BOARDS`: boards that several same-named companies claim, given to the one whose jobs they actually list; and boards detection gets wrong.
  - outbrain.com is pinned to Teads' Greenhouse board. Outbrain took the Teads name after buying it and kept the old site up; its careers links point at teads.com, and detection does not take a board that is not the company's namesake from another site.
- `CORRECTED_STATUSES`: statuses the sites have wrong.
  - atari.com is public. Sites record Warner's purchase in 1976; Atari SA is listed in Paris.
  - bird.co is acquired: bought out of bankruptcy by Third Lane Mobility in 2024.
  - docker.com is active. Mirantis bought Docker Enterprise in 2019; Docker itself is independent.
  - paloaltonetworks.com is public. Companies it bought are listed under its domain.
  - paypal.com is public. Sites record eBay's purchase in 2002, not the 2015 spin-off.
  - poke.cx is acquired. General Catalyst lists it with no status, and its jobs page points at an Ashby board that no longer exists.
  - reddit.com is public. Sites record Condé Nast's purchase in 2006; it has been public since 2024.

## Who owns a board (`claims.ts`)

Several companies can resolve to one board: one company listed under two domains, an acquired one whose site points at its buyer, or namesakes. The board goes to the claimant it is named after, preferring one whose own site showed the board, then the one with the most investors. Claimants of the same name whose sites showed it too are that company under another domain and are folded into it. The rest keep their listing, without jobs.

A board that was matched by name (`guessed`) counts for less than one seen on the company's own site.

## Where a job is (`places.ts`, `geonames.ts`)

Boards write a place however they like: the December 2026 snapshot spelled about 2,000 places 6,128 ways ("San Francisco", "SF Bay Area", "US-CA-San Francisco", "San Francisco, California, United States", "San Francisco HQ"). Each spelling is read against GeoNames and stored as the chain of areas it lies in, so the site can match a city by its state or country. 99% of the job-locations that name a place resolve; the rest are company names ("Chariot HQ"), street addresses and time zones, and are dropped.

- GeoNames' `cities1000` (every town over 1,000 people) is downloaded on every sync. `cities5000` misses towns employers list (Devens, MA; Brisbane, CA); `cities500` resolved nothing more.
- The zip writes each file's size after its data, so the size is read from the central directory. `DecompressionStream` rejects any byte past the deflate stream.
- Region codes are postal abbreviations only in the US. Canada's are numbers, hence the province table; no other country's abbreviations showed up often enough to need one.
- A country is labelled by its full name, so typing "United Kingdom" finds it; "UK" is kept only as the suffix after its cities ("London, UK"). With "UK" as the label, the full name found nothing.
- GeoNames lists a city's old and foreign names, and those often belong to another, smaller city: "Waterloo" is Austin's old name, "Menlo Park" Edison's, "Montgomery" Sahiwal's, "Antioch" Antakya's. A city reached by such a name counts a twentieth of its people. At a tenth, "Valence" was Valencia; at a fortieth, "Roma" was Roma, Lesotho and "Newcastle, UK" a town of 7,000. Still read wrong: "Westminster, London" (Westminster, CO) and a bare "León" (Nicaragua).
- GeoNames has no metro areas. "Bay Area" and "Silicon Valley" are read as San Francisco. Manhattan is its own GeoNames city, but is read as New York so a search for "New York, NY" finds it.
- Some boards put the office's street address in the location ("UK: Manchester (1 Oxford St)", "181 Fremont Street"). A place name between a house number and a street word is a street, not a place.
- Some towns are not in GeoNames at all (Starbase, TX). A name before ", <state>" that is not a town there becomes one.
- How a reading is chosen, in order: how many distinct enclosing areas the phrase also names, whether the same area is named twice ("DE-Germany"), the favoured reading (a hand-picked nickname, or the state over the country for a two-letter code), then size. Distinct areas, not mentions: counting mentions put Portland in New York for "New York, NY, Portland, OR".
- A city named alone needs 10,000 people. A second unqualified place in one phrase needs 100,000: at 10,000 street addresses and time zones came through as "Street, UK" and "Time, Norway"; at 500,000 "Cardiff, London" lost Cardiff.
- Alternate names count only for cities over 100,000 and only in Latin script, which brings in Bangalore, Gurgaon and München without letting small towns' translations collide.

## What is kept between runs (`store.ts`)

JSON files under `apps/sync/.cache`. A missing file reads as empty. A file that exists but does not decode is reported and then read as empty, which makes the run start that piece over.

`remembered` holds answers that cost one request per key and rarely change, such as a company's website on an investor's detail page. Each key is looked up once; a lookup that fails is simply tried again on the next run.

## Writing the snapshot (`snapshot.ts`)

Job descriptions add up to most of a gigabyte. Shard lines are buffered and appended in batches, so a sync holds a few megabytes of them in memory instead of all of them. Details are written while companies are still being indexed, before claims are settled, so once every line is in each shard is rewritten: records the index does not list are dropped, lines are sorted, and the file is compressed in place.

## Reading other people's sites (`http.ts`)

- Third-party payloads omit or null fields freely, hence `maybe`.
- JSON is decoded through a schema so a connector only sees fields it declared.
- `capture` fails with the page's address when a pattern no longer matches, which is how a redesign shows up.
- `paged` fetches page 0, reads the page count off it, then fetches the rest.
- `http.ts` knows no particular site. The client the sync runs on is put together in `client.ts`: a browser's user agent, a minute for each attempt, retries, and sending an attempt once more when its caller asked for that. `fetchJsonCached` is the one caller that asks, for its revalidations; the client does not read headers to guess.
- Retries have one owner, the client. A connector that retries on its own multiplies them: a request that kept answering 429 was once sent 36 times, not 6.
- An attempt has a minute to start answering, and its body a minute more. An attempt that timed out is not made again: a host that hangs was otherwise asked six times and cost six minutes where it used to cost one.
