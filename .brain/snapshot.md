# Snapshot format

## Files (`table.ts`, `ids.ts`)

- The indexes are columnar binary, not JSON, so opening a 100,000-row table costs microseconds.
- No file is named `.gz`: servers decompress such files in transit, and the reader would then unzip plain bytes.
- Every shard is written, even an empty one: a missing file reads as a failed download, not as a company that is gone.

## Jobs (`jobs.ts`)

- A posting's URL is kept as its board's pattern with the posting's own id cut out (5,180 patterns for 91,388 jobs, December 2026): whole URLs added 2.1 MB gzip to the index, patterns 1.6 MB.
- A job's id is a hash of the board's id for the posting, worked out in the browser: kept as a column it was 365 KB gzip, and hashing every row takes 7 to 9 ms on a laptop, only once a search filters by saved or hidden jobs. No two postings of a company share a hash.
- The largest company has 3,376 open jobs, so a company's rows are asked for a page at a time.
- The location menu keeps countries with 25 jobs or more and cities with 250 or more (63 and 46 in December 2026; at 100 it was 93 cities). States are left out: beside their largest city they were the same choice twice ("New York" and "New York, NY").
- A menu's counts are keyed by choice, not by position: the menu comes from `overview.json`, read again after an hour, and the counts from `index.bin`, read once, so a tab left open across a sync holds one of each. Locations are listed busiest first, an order that moves.
- `minSalary` is compared with the top of a range, since the question is whether a job could pay that much and each row prints its range. Compared with the bottom, `$200k+` left out 19,789 jobs whose range reaches it and kept 12,244 (December 2026). The salary sort still reads the bottom.
- Search times over 83,306 jobs on a laptop: 1.9 ms unfiltered, 5.6 ms for `engineer`, 3.7 ms by salary; sorting every match took 5.5, 12.6 and 13.1. A row is tested against the page before indexing, since indexing an array at -1 is a named-property lookup and cost 2.2 ms of each unfiltered search. Company menus are tallied once per company, not per row (0.35 ms). What is left of a word search is finding the word, 3.5 ms.
- Counting locations and dates adds 1.5 ms to an unfiltered search over 124,545 jobs (4.1 to 5.6 ms, December 2026), and takes one for the past day from 0.2 to 1.8 ms, since counting the dates not picked reads past the day asked for. Tallying each menu in a loop of its own and leaving a row at its second miss saved 0.6 ms at most.

## Companies (`companies.ts`, `investors.ts`)

- A company's job count is its roles, not its postings: 91,359 postings are 78,210 roles (Loula's 122 doula postings are 3). A title's last part is set aside when every word names one of the posting's own places, as 327 companies write them.
- Newest posting is kept as an hour, which also ties every company with an undated posting, stamped with the sync's time; ties keep the most-jobs order.
- Investors are a list of numbers per company, held as places are. A bitmask of them saved nothing: one word a company broke every sync at the 33rd investor, and the lists are 20 KB smaller gzipped (December 2026).
- An investor carries its bare domain so the browser does not parse the same 25 URLs on every render to draw logos.

## Dates, pay and text (`domain.ts`, `salary.ts`, `text.ts`)

- A job's age is worded from the hour posted: a written UTC date read as tomorrow's west of Greenwich in the evening.
- Pay by the hour is shown as a rate, and compared by what 2,080 hours come to. That is not a year's pay for a part-time, per diem, 1099, contract or seasonal job: 1,876 of 8,099 hourly jobs, mostly by title (Marathon Health's PRN nurses, gopuff's seasonal shops, Loula's 122 doulas at $100–134 an hour, who topped the salary sort as $208–279k). They show the rate and count as stating no pay when filtered or sorted (December 2026).
- Where a posting states only what meeting a target would bring, its pay is marked OTE (1,797 jobs in December 2026, nearly all sales). It is filtered and sorted as it stands, since nothing says what part of it is certain. A title of "OTE or base" says neither and is left alone.
- USD conversion is rough and only compares salaries. Its rates were last set on 26 December 2026; the ones before had drifted by up to an eighth. A currency without a rate is worth nothing, so its jobs sort last and pass any ceiling.
- U+0130 (İ) is the one BMP character whose lowercase is longer, so it is folded before storing to keep `toLowerCase()` aligned with column offsets.

## Workplace (`workplace.ts`)

- 40,272 of 93,628 jobs (December 2026) had no workplace from their board, title or places, so their description is read. Checked against 32,713 Ashby jobs that state one, its phrases with on-site for the rest agree with 61%, and on-site alone would with 44%. By phrase: a role called remote 98%, "fully remote" and "remote-first" 89%, a role called hybrid 88%, a number of days in the office 77%, a hybrid policy 67% (most of the rest are remote). "Work from home", "working remotely" and "hybrid" standing alone are perks or other senses too often (32%, 53% and 47%) and are not read. Denials ("not a remote role"), conditions ("if this role is remote") and what is said of other jobs or other people ("certain roles are fully on-site", "a stipend for remote and hybrid employees") are struck first: SpaceX, Formic, Faire, Samsara and Waymo put such a line on every posting, and it decided 499 of them. What none of these settles is on-site.
- A board's "on-site" is checked against the description: 1,850 live jobs filed as on-site describe a hybrid week, about 634 of them Anthropic's and 251 Rippling's (December 2026). Only a hybrid role, a hybrid policy or a count of office days overrides it. "Hybrid team", "hybrid environment" and "hybrid options" agree with the board barely more often than a coin toss, so they are read only when nothing states a workplace. Another 102 say "this is a remote role" or carry #LI-Remote (Cribl 44, Oscar 23) and are remote; "remote-first company" is not enough. A stated remote or hybrid is never overridden: 885 remote jobs mention hybrid, nearly all in a policy for people who live near an office.
- Two to four named weekdays in the office are a hybrid week: 109 companies whose board states a workplace name them on hybrid jobs, 31 on jobs filed as on-site, whose text mostly says hybrid too. They made 648 on-site jobs hybrid (Roblox, HubSpot, iManage), 223 of them Workday's "at least half of our time each quarter in the office" (December 2026). One weekday alone is mostly bagels, lunch or a visit, and a span with hours beside it is a shift.
- A remote job whose text asks people near an office to come in (Five9, Glean, Zscaler, about 780) stays remote: it is, for everyone else.
- Five or more days in the office is on-site: where the board states a workplace, "5 days in office" is on-site at 131 of 142 companies and "office … 5 days a week" at 312 of 342. Counts beside lunches, travel, trials, interviews or a month say nothing of where the work is done.
- A job naming only a whole country is remote, except a trade's: of 2,484 such jobs about 400 were on-site, and technicians and warehouse staff are the ones a function picks out. A name that goes on past the country to an office or a word the gazetteer lacks ("US Headquarters", "Philippines - Mphil 3") is one site there, and filed about 150 on-site jobs as remote. "Home Office" as a place is remote: Cloud.com and Workday mark home-based jobs so.
- Places are read for a workplace before the title: of 89,174 cached Greenhouse, Lever and Ashby jobs, that changed three, each for the better ("Manager, Remote Rider Assistance" in "Ann Arbor, MI - Onsite"; "Product Director (Hybrid Casual)" in "Remote Europe"), where reading them as one phrase let the title's word win (December 2026). A title noting "(Hybrid)" is the exception: it was right on 11 of 12 jobs whose place said remote.

## Functions (`function.ts`)

- "Analyst" names no function: of 1,171 titles filed under data for that word alone, 390 were operations, 145 finance, 102 engineering and 77 people (December 2026). Only an analyst of data, insights or reporting is data; any other takes its topic's function, or its department's.
- Some words settle a title only when nothing else in it does ("risk", "store", "billing"), so they are tried after the whole title. That named 3,372 of 7,790 jobs that had no function. Teachers, trainers, tutors, coaches and mentors fit none of the functions and keep none.
- Words too weak to outrank a department ("operator", "consultant", "commercial", "quality") are read only when no department names a function, so they cannot change a job that has one. They named 3,646 of the 6,357 live jobs without a function (December 2026). Workday's 2,317 were the largest share, since it gives no department.
- Those words were chosen by where companies file titles holding them: of 3,411 such titles whose department names a function, 64% agree. The rest are mostly neighbours: a production lead filed under engineering, a consultant under sales. Operators and production staff are operations because the departments of 205 of 279 such titles say so. Words with no majority are left out: "transformation", "integration".
- "Product", "growth", "data", "talent", "assistant" and "program manager" are weaker still: a department beats them, and so does any other word in the title, whether they stand in the title or are the whole department. About half the titles filed under product for that word alone were wrong (a campaign manager for product launches, product support), and so were a quarter of all 5,574 product jobs, being programme managers. Those now follow their department, then operations; technical ones follow it, then engineering, where most of them sit (December 2026).
- A designer of chips, boards, harnesses, pipes or plants is an engineer, and one of courses belongs with people: 160 of 2,368 design jobs. In a department's name, design behind another team ("Engineering, Product, and Design") says nothing.
- A legal engineer (139, mostly Harvey's and Legora's) sets a law firm up with software, as a forward-deployed engineer does, and is sales with them: 70 of them are filed under go to market.
- Two words together often mean another function than either alone: "business developer" is sales, "engineering technician" a trade, "research nurse" clinical, "tax compliance" finance. Reading such pairs first moved about 330 jobs, and titles in Spanish, Portuguese and French with other missing words named 200 more (December 2026).
- The 1,655 still without one, of 129,332, are mostly a bare rank ("Director", "Senior Manager"), coaching and teaching, or a product's name (December 2026).
- Forward-deployed engineers are sales by choice: boards file about half under engineering or product and 9% under sales.
- Talent pools, open applications and test postings are not openings, so the sync drops them by title: 1,049 at 695 companies. "Evergreen" and "waitlist" postings hire, so they stay (December 2026).

## Levels (`level.ts`)

Measured on the December 2026 snapshot of 91,798 jobs, of which 39,280 titles name no level.

- A levelless title is placed by the first years figure its description asks for. The first is five or more in 83% of senior- and staff-titled postings, the fewest in 39%; the most also reads half the "II" titles as senior.
- Bare figures are mostly company history, and "18+ years of age" is no experience (167 hourly jobs read senior before), so a figure counts only as a floor, a span or followed by "experience". Nor is it experience when it is a term to come ("over the next 5 years") or a residency ("lived in the UK for 5 years"), which decided 136 postings' figure. Nor is a ceiling ("up to 5 years"), or a figure that stands in for something easier ("3 births or have 5 years"). That took senior-titled postings read as senior from 49% to 68%.
- A range of levels takes the lowest, the bar to get in: the highest filed 461 titles under staff.
- SDR and BDR are junior: of their postings stating years, 58% ask one or fewer, 3% five or more.
- "Manager" mostly names what someone runs, not whom: wording about reports appears in 59% of Engineering Manager postings and 1–4% of product, program, account and marketing managers'. So only titles whose words lead people are the manager level, chosen by that rate (94% District, 74% Engineering, 69% Tech Lead, against 11–15%). "<X> Manager, Engineering" stays out: all 12 managed a programme or product. Wider wording ("direct reports" anywhere) mostly added the opposite ("you won't have direct reports").
- A sales director is as often a seller as a leader of them: 248 of 475 postings name nobody to lead, and 18 of 18 sampled carry their own quota, so those are senior. An associate director (313, mostly biotech, a median of 8 years asked) is a manager. So is the general manager of a shop, whose posting says café, store or guest three times or more; no general manager of a business has one that does.
- "Lead" and "Associate" name no years: 408 leads ask two or fewer (a store's floor lead) and 392 associates three or more (a lawyer, a scientist). Both are mid.
- "Member of Technical Staff" (845 jobs) is used at every level, so it says none.
- A posting with no level anywhere (15,454) takes the level of the company's same-role postings that state years: that agrees with stated years 84.9% of the time, against 45% for calling all mid. Same company and function did 70–73%, same role elsewhere 71–75%, naive Bayes over words 52–56%.
- Levels take 0.8 s for 130,381 postings, nearly all reading descriptions. A lookbehind runs at every position it stands before, so the years pattern first checks that a figure starts there (3.9 s without). Only lines containing "year" are searched (one pattern over the whole text took three times as long), and the leading-people wording is matched against a lower-cased copy (697 ms case-insensitive, against 217 ms).
