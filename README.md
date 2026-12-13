# Portfolio

A job board for venture-backed companies. It reads the portfolios of 52 venture firms, finds each company's own job board, and indexes every open role into one fast, searchable list.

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
| `index.bin`, `companies.bin` | Columnar, gzipped indexes the browser searches |
| `jobs.json`, `companies.json` | The unfiltered first pages, for server rendering |
| `overview.json` | Counts and filter options |
| `jobs/*.bin`, `companies/*.bin` | Detail records, sharded by key |

The Worker renders first pages and detail pages from those files and never opens an index. In the browser each index is downloaded once and every search and filter runs locally.

A job lives at `/jobs/<company>-<id>` (`/jobs/ramp-1x2y3z`), a company at `/companies/<company>`.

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

## Sources

- **Investors**: `apps/sync/src/vc`, one connector per firm. Each returns the firm's companies with a website and, where the firm runs a job board, links that hint at each company's applicant tracking system.
- **Job boards**: `apps/sync/src/ats`, for Greenhouse, Lever, Ashby, Rippling, Gem, BambooHR, Dover, Comeet, Workable, Breezy, SmartRecruiters and Deel. `detect.ts` finds a company's board from those hints, then its website, then by guessing a board id and checking who owns it. A company has jobs only when a board is found.
- **Places**: [GeoNames](https://www.geonames.org/) (CC BY 4.0). `apps/sync/src/places.ts` reads each job's free-text location against it, so every spelling of a city is one place, filed under its state, country and region.

Companies are merged by website domain. Each is `active`, `public`, `acquired` or `inactive` (shut down), or has no status when no investor says; acquired and inactive companies are listed without jobs. A correction checked by hand goes in the company's record under `override`, which discovery never changes.

The source carries no comments. [.brain/](.brain/README.md) holds what it cannot say: how merging, statuses and overrides work, what each firm's site reports, and how other people's sites behave. [AGENTS.md](AGENTS.md) has the rules for changing the code.

## Deploying

`apps/web/alchemy.run.ts` declares the site: one Worker with the built client and the snapshot as its static assets.

```sh
pnpm --filter @portfolio/web run plan      # preview
pnpm run deploy                            # build and deploy
```

In `.github/workflows/`, `discover.yml` runs discovery daily and commits the records, `sync.yml` runs the sync and deploys hourly and on every push to `main`, and `ci.yml` runs the gate on every push to `main` and every pull request. The sync needs two repository secrets, `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`; to make them:

```sh
pnpm --filter @portfolio/web exec alchemy profile edit --add Cloudflare   # sign in to Cloudflare
pnpm --filter @portfolio/web exec alchemy provider cloudflare token       # prints a scoped API token
gh secret set CLOUDFLARE_API_TOKEN                                         # paste the token
gh secret set CLOUDFLARE_ACCOUNT_ID                                        # paste the account ID
```
