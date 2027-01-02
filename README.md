# Portfolio

A job board for venture-backed companies. It reads the portfolios of 62 venture firms, finds each company's own job board, and combines open roles into one searchable list.

## How it works

```
apps/sync      discover (daily): investors → companies → job boards, into companies/
               sync (hourly):    job boards → snapshot
apps/web       the site: Effect UI pages on a Cloudflare Worker
packages/core  the snapshot format and the search that runs over it
```

There is no database. `discover` keeps one record per company in `companies/` (name, status, investors, job board) and CI commits what changed. `sync` reads every recorded board and writes a **snapshot** of static files into `apps/web/public/data`, which is deployed with the site:

| File | Holds |
| --- | --- |
| `index.br.bin`, `index.bin` | The same jobs index in Brotli and gzip. The Worker streams the browser’s preferred encoding at `jobs.bin` |
| `companies.bin` | Gzipped company index |
| `jobs.json`, `companies.json` | The unfiltered first pages, for server rendering |
| `overview.json` | Filter options |
| `companies/*.bin` | Company records, sharded by slug |
| `links/<company>.json` | Posting URLs and requisition IDs for one company |

The Worker renders first pages and company pages from those files and never opens an index. The browser downloads the current list’s index once and runs every search and filter locally.

A job in search results opens through `/go/<key>`. The Worker reads that employer’s links and redirects to the posting or, if it has closed, to `/companies/<company>`. The browser looks up requisition IDs for Save and Hide so preferences follow the job through edits.

## Commands

```sh
pnpm install
pnpm discover  # record every company and its board in companies/
pnpm sync      # read every board into apps/web/public/data
pnpm dev       # the site at http://localhost:5173
pnpm gate      # typecheck, tests, build and lint: the commit hook and CI run this
pnpm fix       # format and apply safe lint fixes
```

To read only some investors, or only the first companies, run the sync from `apps/sync`:

```sh
node src/main.ts sync --only sequoia,a16z --limit 200
```

### YC posting dates

After reading boards, sync fills missing YC posting dates from each job's structured data. At most four pages are fetched concurrently. Healthy requests need no fixed delay. A 429 or 503 pauses all YC requests, honors Retry-After, and increases request spacing. Failed recovery attempts lengthen the cooldown; a successful recovery resets that wait while retaining learned spacing. After 100 successful responses, spacing decreases by a quarter. The learned pacing and cooldown survive later runs.

The backfill uses up to 25 minutes per sync, with no page-count cap. It caches profile links and checkpoints each completed date. Later runs resume the backlog and skip completed jobs. While the backlog exists this may add up to 25 minutes per run; completion time depends on the rate YC permits from the runner.

### Workday

To fill one board locally before recording it in `companies/`, pass the employer’s Workday URL or its host and site path. Localized links and trailing slashes use the same cache as the canonical board.

```sh
pnpm --filter @portfolio/sync start workday https://postman.wd108.myworkdayjobs.com/en-US/careers/
```

The local command fills `apps/sync/.cache` without changing company records or rebuilding the snapshot. It reports failures even when an older board is available. Hourly sync gives each Workday board 12 minutes and can serve its last complete result if a refresh fails.

Discovery checks the first page of the public jobs search. Sync and local imports read details in batches of 100, saving progress between batches and on failure. They recheck the listing after a multi-batch import. A board is ready once every listing has a valid detail response. Blank descriptions stay out of the index. All details are reused until the title or path changes. At 2,000 results the connector tries to split the search using the board’s filters and checks the counts and job links before publishing.

Workday requires system `curl` 7.84 or newer. A 403 or 429 without `Retry-After` can trigger a second attempt using the optional native client. The connector loads that client on demand. An explicit `Retry-After` skips the second attempt.

Workday has two readers, one for wd5 and one for all other clusters. Each runs up to 12 requests at once, with a limit of four per host and 24 across Workday. Reads pause from Friday 11 p.m. to Saturday 3 a.m. Pacific for weekly maintenance.

- A final 403 or 429 pauses the host for at least 30 seconds. A 503 pauses the cluster. Throttles on other hosts leave an employer eligible.
- For up to five minutes after a pause, each recovering host starts one request at a time, at least a second apart. Four consecutive successes restore normal paging. Another refusal within five minutes doubles the host’s pause up to 15 minutes.
- Longer `Retry-After` deadlines take precedence. The cache preserves deadlines across runs.

## Sources

- **Investors** have one connector per firm in `apps/sync/src/vc`. Each returns company websites and, where available, hiring links that help identify the applicant tracking system. Tiger Global publishes no portfolio and FirstMark blocks automated requests, so their investment lists are checked by hand. FirstMark’s job board still updates automatically.
- **Job boards**: `apps/sync/src/ats`, for Greenhouse, Lever, Ashby, Rippling, Gem, BambooHR, Dover, Comeet, Workable, Workday, Breezy, SmartRecruiters, Deel, HiBob, JazzHR, Jobvite, Leapsome, Recruitee, Teamtailor, ADP, inHire, Keka, Manatal, Oracle, Paycor, Paylocity, Personio, Pinpoint, Polymer, UKG, Zoho Recruit and Work at a Startup, and for eight small systems that one file reads alike (`hosted.ts`: CareerPlug, Freshteam, Gupy, HERP, JobScore, Kula, Trakstar and TriNet). `detect.ts` finds a company's board from those hints, then its website, then by guessing a board id and checking who owns it. A company with none of these is read from its own careers page (`careers.ts`), when the pages it links are jobs. A board that stops answering, or is not read within 90 seconds (5 minutes where each job is a page of its own to find, 12 for Oracle, Paylocity, Workday and Zoho), keeps its last jobs for a week.
- **Places**: [GeoNames](https://www.geonames.org/) (CC BY 4.0). `apps/sync/src/places.ts` reads each job's free-text location against it, so every spelling of a city is one place, filed under its state, country and region.

Companies are merged by website domain. An investor lists each as `private`, `public`, `acquired` or `inactive` (shut down), or says nothing. The site lists a company only while it is private, public or acquired and has open jobs; one no investor labels stays off until a person checks it and records a `fallback`. A correction checked by hand goes in the company's record under `override`, which discovery never changes.

Set `override.excluded` to `true` to keep a company out of sync while discovery maintains its record. Other companies sharing its board remain eligible. For a board that also advertises marketplace work, prefix a department with `-` in `override.departments` or list individual titles in `override.excludedTitles`. Titles match exactly after whitespace is collapsed and trimmed.

Sync drops jobs classified as Retail, Trades or Clinical before building the snapshot. Unclassified jobs stay visible. Companies with no remaining jobs disappear from the directory.

A company's page is addressed by its name, or by its domain when another company already has that name. Discovery gives the address once and keeps it through a new name or domain, since job links and saved jobs are built on it too. The record holds it under `slug` when it is not simply the name.

The source carries no comments. [.brain/](.brain/README.md) holds what it cannot say: how other people's sites behave, and the measurements behind its choices. [AGENTS.md](AGENTS.md) has the rules for changing the code.

## Deploying

`apps/web/alchemy.run.ts` declares the site: one Worker with the built client and the snapshot as its static assets. The deploy also writes `sitemap.xml` and `robots.txt`; the address they name is `SITE` in `apps/web/src/routes.ts`, which shared links use too, to be changed with the domain.

```sh
pnpm --filter @portfolio/web run plan      # preview
pnpm run deploy                            # build and deploy
```

In `.github/workflows/`, `discover.yml` runs daily. It commits the records and fails if a firm’s page no longer reads as its connector expects. Only `main` pushes those commits. To time discovery on a branch, run `gh workflow run discover.yml --ref <branch>`. The job restores the cache and runs the commit hook on the runner.

`ci.yml` runs the gate on every push to `main` and every pull request.

`sync.yml` reads every recorded board hourly and on each push to `main`. Eight readers each produce one file. The publisher checks that every company with a board appears exactly once, resolves locations and competing claims across all results, and builds the snapshot. If most boards on a system fail, the run reports the outage after deploying the snapshot.

To benchmark a pushed feature branch, run `gh workflow run sync.yml --ref <branch>`. Add `-f cold=true` to skip all Actions caches, including dependencies and HTTP responses. Branch runs build and prerender the site. Only `main` checks Cloudflare credentials and deploys.

On a cache miss each reader restores its last public listings, first-seen dates and provider limits from the branch or `main`, then reads every board. The publisher recovers icons the same way. The two latest history artifacts per reader and branch expire after seven days. Anyone with repository read access can download them. Keep raw API responses, discovery data and secrets out of these files. A forced cold run needs a previous history for every reader.

Set the repository secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` for deployment. The Worker uses `SYNC_DISPATCH_TOKEN` to start the hourly workflow on GitHub.

```sh
pnpm --filter @portfolio/web exec alchemy profile edit --add Cloudflare   # sign in to Cloudflare
pnpm --filter @portfolio/web exec alchemy provider cloudflare token       # prints a scoped API token
gh secret set CLOUDFLARE_API_TOKEN                                         # paste the token
gh secret set CLOUDFLARE_ACCOUNT_ID                                        # paste the account ID
gh secret set SYNC_DISPATCH_TOKEN                                         # paste the workflow dispatch token
```
