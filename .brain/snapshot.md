# Snapshot format

Written by `apps/sync`, read by `apps/web`, defined in `packages/core`.

## Tables (`table.ts`)

`index.bin` and `companies.bin` are one columnar binary container. Numeric columns are zero-copy typed-array views and string columns one decoded string plus offsets, so opening a 100,000-row table costs microseconds, not a JSON parse.

## Ids and shards (`ids.ts`)

- A posting's id is FNV-1a over its identity: a stable 32-bit number independent of sync order.
- Detail records live in a fixed number of gzipped shards, one `key<TAB>JSON` line each, so a page view downloads a few dozen records and parses one.
- No file is named `.gz`: servers decompress such files in transit, and the reader would then unzip plain bytes.
- Every shard exists, even empty, with sorted lines, so two syncs of the same data write the same bytes.

## Jobs (`jobs.ts`)

- Rows are stored newest first. A search answers by company: companies in the order of their newest matching job, 25 a page, each with its three newest matching jobs and a count. The largest company has 3,376 open jobs, so a company's rows are asked for a page at a time (`shown`). A search for one company opens it to a full page; the company pages the sync writes are that search.
- Only filters a query uses become checks, so the unfiltered scan does no per-row work.
- A posting is identified across snapshots by (company, id), packed into one float so the saved and hidden checks are one Set lookup per row.
- Places are one dictionary of labels with a parent link each, every area before the areas inside it, so one forward pass spreads a match to everything within. A job points at a set of places; a location filter marks the sets it touches, so the per-row check is one lookup.
- A place is written as region, country, state and city, with an empty label for a missing level, so a label's depth says what kind of place it is.
- The location menu is worked out by the sync and shipped in the overview: the four regions, countries with 25 jobs or more, cities with 250 or more, busiest first, then "More cities" for the rest of a country's cities (63 countries and 46 cities in December 2026; at 100 jobs it was 93 cities). A job placed only in a country or state is found by the country. States are left out: beside their largest city they were the same choice twice ("New York" and "New York, NY").
- A location filter is a list of region, country and city slugs, and `<country>.more` for More cities; no place slug has a dot. More cities excludes the cities in the menu, which the browser already has. States are not addressable, so a slug never means two places ("Georgia" is the country). The browser builds the slug map on the first location filter.
- A row shows a job's first three places and how many more.
- `minSalary`: 0 is any, else a floor in thousands of USD on the bottom of the range or the single figure. Compared with the top, `$150k+` kept a job paying $120-180k.
- A search walks the rows once, newest first, keeping each match, its company's count and best rank, and tallying each menu's choices: a row failing only one menu's filter counts for that menu alone, which is what each choice would leave with the other filters on. Company menus (Investor, Status) are tallied once per company from those counts; per row they cost 0.35 ms unfiltered. Newest first needs no sort. For other orders each match is scored once, each company keeps its best row, companies are sorted, and only the page's 25 have their rows gathered, so no search sorts every match.
- Relevance ranks a title with the words side by side over one with them apart over a match on the company name alone, shorter titles first within each; salary ranks by the USD floor to the nearest thousand. Ties fall to the newer row.
- Over 83,306 jobs on a laptop, every job, `engineer` and by salary take 1.9 ms, 5.6 ms and 3.7 ms (sorting every match took 5.5, 12.6 and 13.1). Two steps mattered: testing a row's page before indexing (each match off the page indexed an array at -1, which the engine looks up as a named property, 2.2 ms of each unfiltered search), and summing investor counts by walking each counted company's set bits instead of asking every company about every investor. What is left of a word search is finding the word: 3.5 ms for `engineer`.
- A company's status is a column of the job index, one byte per hiring company, so a job search filters and counts by it without the directory.
- The overview holds counts and filter options, small enough to ship with every page.

## Companies (`companies.ts`, `mask.ts`)

- Rows are stored by open roles, most-hiring first.
- A company's job count is its roles: postings with the same title, department and level, case and spacing aside, are one role however many places they are in. A title's last part is set aside when every word names one of the posting's own places ("Regional Account Manager - Portland, OR"), as 327 companies write them. That made 91,359 postings 78,210 roles (Gopuff's 758 are 280, Loula's 122 doula postings 3). The shown title keeps its place. The companies list, its order, the company page link and investors' totals use roles; the job search counts postings, since each is a row.
- The directory carries each company's newest posting as an epoch hour, 0 for none, for "Newest jobs first". An hour matches how ages are written and ties every company with an undated posting (stamped with the sync's time); ties keep the most-jobs order.
- A company's investors are a bitmask in snapshot order, one 32-bit word per 32 investors. A search marks the companies sharing an investor with those asked for once, before walking rows.
- An investor carries its domain beside its URL, bare of `www` like a company's: logos are asked for by domain, one per backer per group, and the browser was parsing the same 25 URLs on every render.

## Dates, pay and text (`domain.ts`, `salary.ts`, `text.ts`)

- Posting dates are days since the epoch. A job's detail record carries the posting hour, and its page words the age as the list does, in hours for the first day: a written UTC date read as tomorrow's west of Greenwich in the evening. Salaries are written for a reader, so neither the Worker nor the browser formats one.
- A company's detail record carries the newest page of its jobs and their count.
- A salary is an annualised range in whole currency units. Conversion to USD is rough and used only to compare: the salary filter, the salary order, and the sync's year's-pay tests. A currency without a rate is worth nothing to all three, so its jobs sort last and pass any ceiling; the table holds every currency paid as of December 2026. Ranges show in thousands, `$180–240k`.
- U+0130 (İ) is the one BMP character whose lowercase is longer than itself. Folding it before storing keeps `text.toLowerCase()` aligned with a string column's offsets.

## Classifying titles (`classify.ts`, `level.ts`)

Measured on the December 2026 snapshot of 91,798 jobs.

- Rules are ordered and the first match wins, so customer-facing "engineer" titles are claimed before the generic engineering rule. The lead phrase names the role ("Product Manager, Growth" is product); the team suffix and ATS department only break ties.
- A level comes from the title first; a level word there (Senior, II, Associate) is never overridden. 39,280 titles had no word for a level or for leading people.
- Such a title is placed by the first years figure its description asks for: one or fewer junior, five or more senior. The first is the headline; later ones are about one skill. Against 2,034 senior- and staff-titled postings stating several figures, the first is five or more in 83%, the fewest in 39%, the most in 93%, but the most reads half the "II" titles as senior.
- A figure counts as a floor or span ("5+ years", "3-5 years", "six or more years", "at least 2 years") or when "experience" follows within a few words. A bare figure is mostly company history ("doubled revenue in 6 years"); "18+ years of age" is no experience (167 hourly jobs read senior before); twenty and up is history. This took senior-titled postings read as senior from 49% to 68%.
- Years are read within one line, since a paragraph ending in a number and one starting "years of experience" are two thoughts. Only lines mentioning years are searched, found by the word: one pattern over the whole text took three times as long, splitting every description twice as long.
- A range of levels ("Senior/Staff", "Engineer I-III") takes the lowest, the bar to get in, so Senior shows every job a senior can apply for; the highest filed 461 under staff. A numeral is a grade (I or 1 junior, II mid, III and up senior) and ranks below a word ("Senior Scientist I/II" is senior). An arabic numeral is a grade only as the role's last word ("Technician 3, Manufacturing"), not "x 2 New Roles".
- SDR and BDR titles are junior: of their postings stating years, 58% ask one or fewer and 3% five or more. A level word or grade still outranks ("Senior BDR").
- "Manager" mostly names what someone runs, not whom: wording about reports appears in 59% of Engineering Manager postings but 1–4% of product, program, account, customer success and marketing managers'. So a manager title is the manager level only when its words lead people (a title starting "Manager"; Engineering, Store, Area, District, Regional, Site, SDR, Group Product or Tech Lead Manager and the like; Director; Team Lead, Supervisor, Foreman), chosen by how often such postings mention reports (94% of District, 74% of Engineering, 69% of Tech Lead Managers, against 11–15% of product, program, account and customer success managers), or when its description says so. A Shift Lead stays out, and so does "<X> Manager, Engineering" (all 12 such jobs managed a programme or product). "Individual contributor" and "no direct reports" outweigh any such wording. Wider wording ("people management", "direct reports" anywhere) mostly added the opposite ("you won't have direct reports").
- An executive word counts only as the role itself: "Executive Assistant to the CEO" and "Chief of Staff, CFO" name whom the job serves; "Chief of Staff" reads senior. Level words that are no level: "Member of Technical Staff" (845 jobs, every level) and its imitations, "Staff Accountant", "Staff Psychiatrist", "Shift Lead", "University Recruiter", "Associate General Counsel" (senior), a fellowship (junior unless Technical or Distinguished). Chief Engineer, Chief Architect and Field CTO read staff. AVP and RVP are executive.
- A posting whose title and description say nothing (15,454 jobs) takes the level most of the company's postings for the same role ask for, the lower on a tie, else mid. The role is the title up to its first comma, bracket, bar or spaced dash. Guessing each such posting from the rest agrees with its stated years 84.9% of the time (81.8% counting only peers with a different description), against 45% for calling all mid; it placed 2,906 jobs. Peers are only postings placed by their years, since a titled level is a different rung. Wider peers did worse: same company and function 70–73%, same role elsewhere 71–75%, description words 37–83% on few postings, naive Bayes 52–56%. QuintoAndar starts every title with its name and a bar, so its 68 postings are one role.
- Levels take 0.6 s for 91,798 jobs, nearly all reading descriptions. The leading-people wording is matched against a lower-cased copy with one word boundary: case-insensitive with a boundary per alternative took 697 ms against 217 ms.
