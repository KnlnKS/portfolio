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
