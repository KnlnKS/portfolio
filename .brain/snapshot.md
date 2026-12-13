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
- A place is written as its region, country, state and city, in that order, with an empty label for a level it lacks (a city GeoNames files under no state), so the depth of a label says what kind of place it is.
- The location menu is worked out by the sync and shipped in the overview: the four regions, each region's countries with 25 jobs or more, and each country's cities with 250 or more, busiest first, then a "More cities" row for the rest of that country's cities. In the December 2026 snapshot that is 4 regions, 63 countries and 46 cities, 32 of them in the US, under 14 countries; at 100 jobs it was 93 cities, 61 in the US. More cities covers cities only: a job placed in a country or state alone is found by the country, and ticking every row under a country ticks the country. States are left out: beside their own largest city they were the same choice twice ("New York" and "New York, NY", "Karnataka, India" and "Bengaluru, India").
- A location filter is a list of slugs of the region, country and city labels, and of `<country>.more` for More cities. No place slug contains a dot. The cities More cities leaves out are the ones in the menu, which the browser already has, so it needs no column of its own. States are not addressable, so a slug never means two places ("Georgia" is the country). The browser builds the slug map once, on the first location filter.
- A row shows a job's first three places and how many more it has.
- `minSalary`: 0 is any, anything else is a floor in thousands of USD on the bottom of the range, or on the single figure a board gives. Compared with the top, `$150k+` kept a job paying $120-180k.
- A search walks the rows once, newest first. For each match it keeps the row, its company's count and the best rank any of the company's rows has, and tallies each menu's choices: a row that fails only one menu's filter is counted for that menu alone, which is what each choice would leave with the other filters still on. Menus about the company (Investor, Status) are tallied once per company from those counts, not once per row: tallying them on every matching row cost 0.35 ms on the unfiltered search. Newest first needs no sort, since the walk meets companies in that order. For any other order each match is scored once, each company keeps its highest-scoring row, the companies are sorted by it, and only the page's 25 have their rows gathered and sorted, so no search sorts every match.
- Relevance ranks a title holding the words side by side over one holding them apart over a match on the company's name alone, and the shorter title first within each; salary ranks by the floor in USD, to the nearest thousand. Ties fall to the newer row.
- Measured over 83,306 jobs on a laptop: the newest-only search this replaced took 2.7 ms for every job and 5.2 ms for `engineer`. Sorting every match and tallying through a function per menu took 5.5 ms and 12.6 ms, and 13.1 ms by salary. With one walk and only the page sorted it took 4.5 ms, 6.7 ms and 6.8 ms, and 2.2 ms of each unfiltered search went on gathering the page's rows: every match outside the page indexed an array at -1, which the engine looks up as a named property. Tested before indexing, the three take 2.1 ms, 6.2 ms and 4.2 ms. Summing a count per investor by walking each company's set bits, and only for companies with a count, instead of asking every company about every investor, brings them to 1.9 ms, 5.6 ms and 3.7 ms. What is left of a word search is finding the word: 3.5 ms for `engineer` across the titles.
- A company's status is a column of the job index, one byte per hiring company, so a job search can filter and count by it without opening the directory.
- The overview holds counts and filter options, small enough to ship with every page.

## Companies (`companies.ts`, `mask.ts`)

- Rows are stored by open roles, so results come out most-hiring first.
- A company's job count is its roles: postings with the same title, department and level, case and spacing aside, are one role however many places they are posted in. A title's last part is set aside when every word of it names one of the posting's own places ("Clinical Provider (Perth, Australia)", "Regional Account Manager - Portland, OR", "Retail Key Holder, Santa Clara, #407"): 327 companies wrote the place into titles that way. In the December 2026 snapshot that made 91,359 postings 78,210 roles: Intellect's 286 are 115, Gopuff's 758 are 280, Loula's 122 doula postings are 3, Allara's 411 are 26. The shown title keeps its place. The companies list, its most-jobs order, the company page's link and the investors' totals use this count; the job search and its "N jobs at M companies" still count postings, since every one is a row.
- The company directory carries each company's newest posting as an epoch hour, 0 for a company with no open jobs, for the "Newest jobs first" order. An hour matches how ages are written. It also ties every company with an undated posting, since those are stamped with the sync's time: in the December 2026 snapshot the first 11 companies share the newest hour and the next 26 the hour before. Ties keep the most-jobs order, so a company whose newest job is "Just now" is ranked by how much it is hiring.
- A company's investors are a bitmask in the order the snapshot lists them, one 32-bit word for every 32 investors, so the column holds that many words a company. A search marks the companies that share an investor with the ones asked for once, before it walks the rows. One word a company was the format until the 33rd investor, when every sync failed at its last step.
- An investor carries its domain beside its URL, bare of `www` like a company's. Every logo is asked for by domain, and a page of jobs draws one per backer per group, so the browser was parsing the same 25 URLs again on every render. The sync also drops any listing on an investor's own domain, and reads the same field.

## Dates, pay and text (`domain.ts`, `salary.ts`, `text.ts`)

- Posting dates are days since the Unix epoch.
- A job's detail record carries the hour it was posted, and its page words the age as the list does, in hours for the first day. A written UTC date read as tomorrow's to anyone west of Greenwich in the evening. Its salary is still written for a reader, so neither the Worker nor the browser formats one.
- A company's detail record carries the newest page of its jobs and the count of all of them.
- A salary is an annualised range in whole currency units. Conversion to USD is rough and only used to compare salaries across currencies: a salary filter, the order by salary, and the sync's tests of whether a figure can be a year's pay. A currency without a rate is worth nothing to all three, so its jobs sort last and pass any ceiling; the table holds every currency a posting was paid in as of December 2026. Ranges are shown in thousands, as `$180–240k`.
- U+0130 (İ) is the one BMP character whose lowercase form is longer than itself. Folding it before storing keeps `text.toLowerCase()` aligned with a string column's offsets.

## Classifying titles (`classify.ts`)

- The rules are ordered and the first match wins, so customer-facing "engineer" titles are claimed before the generic engineering rule sees them.
- The lead phrase names the role ("Product Manager, Growth" is product, not marketing). The team suffix and the ATS department only break ties.
- Unmarked titles ("Software Engineer") are overwhelmingly mid-level.
