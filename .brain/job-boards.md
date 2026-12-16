# Job boards

## Pay (`connector.ts`, `pay.ts`)

Measured over 13,704 figures from some 1,250 boards (December 2026).

- Period labels are often wrong, always the same way: a year's pay under a shorter period (Waymo's 251,000 as "Hourly"). No real hourly rate was above 160 dollars and no false one below 70,000; no real monthly one above 19,532, no false one below 110,000. So a rate that would exceed 500,000 a year is already a year's pay.
- A figure under 100 labelled yearly or not at all is hourly (392 of 413 such figures under 1,000 were hourly jobs). The rest were thousands left off, and fall under the floor.
- Under 5,000 a year is never pay (placeholders of 1 or 2, a dentist's day rate); above the dollar ceiling is a typo (Illumio's 264 million). The highest real figure was OpenAI's 1,100,000.
- A range spanning over four times its bottom (40 of 33,639) is a digit lost or added (Natera $8,300–$124,400, Samsara £93,000–£1,400,000) or a commission or founding role. When ten times the bottom is within twice the top, it reads as whichever corrected range sits nearer $180k, the median US range; otherwise as its top.
- Statements in several currencies are one job priced in several countries, and stay within 3.2 times of each other in dollars. Reading only the first showed 15 of 314 postings another country's pay, so the one in the posting's own country's money is shown; past six times apart none is, since one is a typo and nothing says which. Same-currency statements are never merged: they are as often base beside bonus.

## Downloading only what changed (`http.ts`)

- Greenhouse, Ashby and Lever answer `If-None-Match` with a 304; none can list jobs changed since a date. A kept answer also stands in when a board answers 429 or 5xx after retries, since Greenhouse refuses a dozen or so boards when syncs run close together; never for 404 or 410, which is how a board is known gone.
- Node's fetch adds `Cache-Control: no-cache` to any `If-None-Match` request, and Lever then sends the whole board in 2 to 8 s. Sending `Cache-Control: max-age=0` gets a 304 in 0.15 s. One Lever request in fifteen still stalls 1 to 13 s, so a revalidation silent for 2 s is sent again.
- A schema requires a field only when every answer carries it (Ashby's `compensationTiers`, all 16,432; `address`, all 34,804 jobs), so cached answers from before it was read stop decoding and are fetched again.

## System by system

- **Greenhouse**: no board id has a dot (none of 1,029; 49 of Ashby's 1,714 do), so dotted guesses, 38% of them, are never sent. Dashed ids are rare but still guessed: one found Iris Labs, whose site no longer names its board. The company name says nothing about which company it is; its postings' links, its descriptions and the logo link on `embed/job_board?for=<id>` do (some boards 403 that page). The hosted page redirects to the company's careers page and is no use. Descriptions are entity-escaped. `updated_at` is an edit time, so a job without `first_published` is undated; all 1,249 jobs on 13 cached boards had one (December 2026).
  - `boards-api.greenhouse.io` refuses an address after about 1,000 requests in a clock minute, with 429s and no `Retry-After` until that minute ends and sometimes the next; 900 a minute holds. It also refuses now and then far under that, unpredictably and regardless of bytes or the hour's total, costing a minute each time. No endpoint lists boards, so each guess is a request.
- **Lever**: EU sites are a separate instance, ids `eu:<site>`.
- **Ashby**: robots.txt disallows `/api/`, and the API names no organization or website, so a guess is checked against the public page's boot data (3,000 pages at 50 a second, none refused). `isRemote` is also true for hybrid roles.
- **Rippling**: without `groupJobsByLocation` a job repeats per location. The current embed is a `<div id="rr-job-board" data-job-board-id>` drawn by a script, so no `ats.rippling.com` address appears in the page.
- **Gem**: no ETag. Embeds load `jobs.gem.com/gem/embed`, which reads as Gem's own board and gave five companies Gem's jobs.
- **BambooHR**: a live board answers `/careers/list` and each job's `/detail` without forwarding. A missing board forwards to www.bamboohr.com instead of answering 404, and one whose careers site is switched off forwards to `/login.php`, which forwards to SAML and back without end (Elementary, December 2026). So any forward is a gone board, and none is followed.
- **Dover**: newer links are `app.dover.com/dover/careers/<uuid>`, where `dover` is fixed and would read as Dover's own board.
- **Comeet**: the hosted page needs both name and uid, forwarding home when either is wrong, and embeds every position, so no API token is needed. Its only date, `time_updated`, is when a job was last edited, and it keeps moving: 32 of Alice's 37 jobs had one from the last 18 hours (December 2026). Nothing says when a job was posted, so its jobs are undated. A deactivated account answers 200 with a page saying so and no positions (Rapid, December 2026).
- **Workable**: a job in several places is an entry per place sharing one `shortcode` (Weekday: 1,425 entries for 913 jobs). `/j/<shortcode>` links name no account.
- **Breezy**: `location.is_remote` is also true for hybrid; `remote_details.value` says which.
- **SmartRecruiters**: a missing company is an empty list, not a 404.
- **Deel**: a missing board is a 200 titled "Job Board Not Found".
- **Leapsome**: a portal lists postings without descriptions, so each is asked once. Its page shows the portal's shared opening and closing around every description.
- **HiBob**: `/api/job-ad` serves a whole site with descriptions, and answers 401 without a `companyidentifier` header naming the subdomain. An unknown company is also a 401, not a 404.
- **Work at a Startup** (YC): www.ycombinator.com answers about fifteen requests a minute, but www.workatastartup.com serves the same jobs and took 4,900 requests in 31 s, sixteen boards at once, without refusing (December 2026); a warm read of all 1,000 boards takes 12 s. A company's page lists its jobs without descriptions or dates, and a job's page answers 406 without `Accept: text/html`. A closed job can stay listed while its page forwards to the YC profile.
  - Listings go stale (DoorDash's were two years old while its Greenhouse board was live), so a YC board is a backup: taken only when a company has no board of its own, even a quiet one, and YC lists jobs, and searched past on the company's day. YC's directory says which companies are hiring, which gives 1,468 hints; about two in three had no other board.
- **Workday** is not read. Its `wday/cxs/<tenant>/<site>/jobs` API answers curl, but Cloudflare in front of it refuses Node's fetch with 429 whatever the user agent or HTTP version: 32 of the 40 Workday sites on boardless companies' careers pages refused the first request from Node, while curl from the same address got through (December 2026). A site also refuses everything for many minutes after two requests a second, even from curl.
- **Teamtailor**: no public API without a key, but every career site serves `/jobs.rss` with places, department and `remoteStatus` (`none`, `onsite`, `hybrid`, `fully`), and links it from its pages, which is how a custom domain (careers.voi.com) is found. The feed's `tt` namespace tells it from any other system's.
- **Recruitee**: `<company>.recruitee.com/api/offers/` lists everything; pay figures are strings. Custom careers domains call that address from their pages.
- Gem, BambooHR, Dover, Comeet, Workable, Breezy, SmartRecruiters, Deel, HiBob, Leapsome, Teamtailor and Recruitee say nothing cheap to check a guess against, so their boards are found only where a page links them.
- Of 5,374 boardless companies' careers pages, Workable was on 57 and Breezy on 26, ahead of every other unread system but Workday.

## Finding a company's board (`detect.ts`)

- Investors keep apply links to boards companies have left (Apollo's dead Greenhouse board), so hints that name no live board count as none.
- A guessed id resolves to _some_ company more often than not, so it counts only when the board names the company's site as a whole host. A matching name never counts: of 271 boards matched by name, 18 linked another company's site and others were namesakes (`nurix` is Nurix Therapeutics, not nurix.ai). Of 25 dropped boards checked by hand, 22 were right but never name the site and are set in `override`.
- Guesses cannot be thinned by what pages show: 42 of 62 boards found by guessing belong to companies whose pages never mention Greenhouse. A search from nothing sends Greenhouse 13,680 requests, at least fourteen minutes from one address.
- Only "no such board" is an answer; anything else fails detection, so "none" always means a proper search.
- A page on another site vouches only for a board named after the company: Notion and Medium pages name their hosts' boards, acquirers' pages their own.
- An own page naming more than three boards, none its namesake, lists other employers: of 180 detections not named after the company, every such page named 4 to 390, and no real careers page more than two. A company whose only careers link is its parent's (Splunk at Cisco) is left without a board.
- Many careers pages name their board only in their own scripts, so up to eight are read, preferring paths about jobs or naming a system as a whole word (`gem` is in every `management.js`). A browser audit of 260 boardless companies found 24 boards the crawler missed; job leads, settings and scripts reach nine.
- A boardless company is searched every 14 days on a day its domain picks: counting from the last search made 6,645 of 7,004 due together after a cold run.
- About 140 companies' sites name a board the public API does not serve (Crossbeam, EvenUp, Coda), so a board that answers 404 waits for the company's day instead of being found again every run.

## Pacing the hosts (`client.ts`)

Hosts count requests, not connections, so each is asked in turn: Greenhouse every 66 ms, Ashby's pages every 20 ms. A 429 stops the host for a minute and the request is retried. Bounding the companies searched at once was not enough: at sixty-four, Greenhouse refused 122 of 1,983. With hosts paced, 256 companies are searched at once; at 64 a search from nothing took twenty minutes where Greenhouse's pace allows fifteen, because company sites answer slowly.
