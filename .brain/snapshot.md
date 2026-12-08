# Snapshot format

Written by `apps/sync`, read by `apps/web`, defined in `packages/core`.

## Tables (`table.ts`)

`index.bin` and `companies.bin` are one columnar binary container. Numeric columns are read as zero-copy typed-array views and string columns as one decoded string plus offsets, so opening a 100,000-row table costs microseconds, not a JSON parse.

## Ids and shards (`ids.ts`)

- A posting's id is FNV-1a over its identity: a stable 32-bit number that does not depend on sync order.
- Detail records live in a fixed number of gzipped shards, one `key<TAB>JSON` record per line, so a page view downloads a few dozen records and parses exactly one.
- No snapshot file is named `.gz`. Servers that see that extension decompress the file in transit, and the reader would then unzip plain bytes.
- Every shard file exists, even when empty, and its lines are sorted, so two syncs of the same data produce the same bytes.

## Jobs (`jobs.ts`)

- Rows are stored newest first, and a search filters the whole index in one pass.
- A search answers by company: companies in the order of their newest matching job, 25 to a page, each with its three newest matching jobs and the count of all of them. The largest company has 3,376 open jobs, so a company's rows are only ever asked for a page at a time (`shown`). A search for one company starts it open to a full page, since that company is then the whole answer; the company pages the sync writes are that search.
- Only the filters a query actually uses become checks, so the common unfiltered scan does no per-row work at all.
- A posting is identified across snapshots by (company, id). Packing both into one float keeps the saved and hidden checks to a single Set lookup per row.
- Places are one dictionary of labels with a parent link each, every area stored before the areas inside it, so one forward pass spreads a match to everything within it. A job points at a set of places; a location filter marks the sets it touches, so the per-row check is still one lookup.
- A location filter that equals a label picks that place alone; otherwise it picks every label containing it. Choosing "San Francisco, CA" from the list does not also pick "South San Francisco, CA".
- Places are matched without accents, case or punctuation, so "Sao Paulo" finds "São Paulo, Brazil" and "washington dc" finds "Washington, D.C.". The browser folds the labels once, on the first location search. `searchable` is the one fold: the gazetteer keys its names with it, the index folds labels and aliases with it, and a typed location goes through it.
- Each spelling a board used for a place ("Bangalore", "NYC", "SF Bay Area") is stored as an alias of the place it most often named among the jobs in the index, and is matched like a label. The gazetteer only reports which spelling named which place; the index counts them, so a posting that loses its board to another company has no say. A filter equal to an alias picks that place alone, so an alias must never hide a namesake: one its own label already contains ("Portland" for "Portland, OR") is left out, and so is one that is a word of a label outside its place ("LA" for Louisiana, beside "La Jolla, CA"; "Salisbury" for Harare, its old name). The December snapshot keeps 155 aliases, 2 kB of the index. The rule costs "München": "Kirchheim bei München, Germany" has it as a word, so only "Munich" finds Munich.
- A row shows a job's first three places and how many more it has.
- `minSalary`: 0 is any, 1 is "salary listed", anything else is a floor in thousands of USD.
- The overview holds counts and filter options, small enough to ship with every page.

## Companies (`companies.ts`, `mask.ts`)

- Rows are stored by open roles, so results come out most-hiring first.
- A company's investors are a bitmask, in the order the snapshot lists them, which is why there can be at most 32.
- An investor carries its domain beside its URL, bare of `www` like a company's. Every logo is asked for by domain, and a page of jobs draws one per backer per group, so the browser was parsing the same 25 URLs again on every render. The sync also drops any listing on an investor's own domain, and reads the same field.

## Dates, pay and text (`domain.ts`, `salary.ts`, `text.ts`)

- Posting dates are days since the Unix epoch.
- A job's detail record carries its date already written for a reader ("Dec 8, 2026", the UTC day the index counts from), as it does its salary, so neither the Worker nor the browser formats one.
- A company's detail record carries the newest page of its jobs and the count of all of them.
- A salary is an annualised range in whole currency units. Conversion to USD is rough and only used to compare salaries across currencies. Ranges are shown in thousands, as `$180–240k`.
- U+0130 (İ) is the one BMP character whose lowercase form is longer than itself. Folding it before storing keeps `text.toLowerCase()` aligned with a string column's offsets.

## Classifying titles (`classify.ts`)

- The rules are ordered and the first match wins, so customer-facing "engineer" titles are claimed before the generic engineering rule sees them.
- The lead phrase names the role ("Product Manager, Growth" is product, not marketing). The team suffix and the ATS department only break ties.
- Unmarked titles ("Software Engineer") are overwhelmingly mid-level.
