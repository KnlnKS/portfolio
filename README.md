# Portfolio

A job board for venture-backed companies. It reads the portfolios of 23 venture firms, finds each company's own job board, and indexes every open role into one fast, searchable list.

## How it works

```
apps/sync      daily job: investors → companies → job boards → snapshot
apps/web       the site: Effect UI pages on a Cloudflare Worker
packages/core  the snapshot format and the search that runs over it
```

There is no database. `apps/sync` writes a **snapshot** of static files into `apps/web/public/data`, and the site is deployed with it:

| File | Holds |
| --- | --- |
| `index.bin`, `companies.bin` | Columnar, gzipped indexes the browser searches |
| `jobs.json`, `companies.json` | The unfiltered first pages, for server rendering |
| `overview.json` | Counts and filter options |
| `jobs/*.bin`, `companies/*.bin` | Detail records, sharded by key |

The Worker renders the first page and detail pages from those files and never opens an index. Once a page is running in the browser it downloads the index and answers every search and filter locally.

A job lives at `/jobs/<company>-<id>`, for example `/jobs/ramp-1x2y3z`, and a company at `/companies/<company>`.

The source carries no comments. What a name, a test or a commit message cannot hold, mostly how other people's sites and APIs behave, is written down in [.brain/](.brain/README.md). [AGENTS.md](AGENTS.md) has the rules for changing the code.

## Commands

```sh
pnpm install
pnpm sync    # full sync into apps/web/public/data
pnpm dev     # the site at http://localhost:5173
pnpm gate    # typecheck, tests, build and lint: the commit hook and CI run this
pnpm fix     # format and apply safe lint fixes
```

The sync takes arguments, and has two commands for working on a connector:

```sh
cd apps/sync
node src/main.ts sync --only sequoia,a16z --limit 200
node src/main.ts portfolio greylock          # what one investor lists
node src/main.ts board ashby ramp            # what one job board lists
```

`apps/sync/.cache` remembers which job board each company uses, so only the first run has to look for them.

## Sources

- **Investors** live in `apps/sync/src/vc`, one file each, registered in `registry.ts`. A connector returns the investor's companies with a website and, where the investor runs its own job board, links that hint at the company's applicant tracking system.
- **Job boards** live in `apps/sync/src/ats`: Greenhouse, Lever, Ashby and Rippling. `detect.ts` finds a company's board from those hints, then its website, then by guessing a board id and checking who owns it.
- **Places** come from [GeoNames](https://www.geonames.org/) (CC BY 4.0). `apps/sync/src/places.ts` reads each job's free-text location against it, so every spelling of a city is one place, filed under its state, country and continent.

Investors' lists are merged into one company per website domain. The same name on several hosts of one site (`roblox.com`, `corp.roblox.com`) is one company, and so are same-named entries whose own sites each show the same job board (`cognition.ai`, `cognition.com`). Same-named entries without that evidence are kept apart, since most are different companies.

A company appears with jobs only when one of those four boards is found for it.

## Company status

Each investor connector reports a company's status as its site gives it: `active`, `public`, `inactive` or `acquired`, or nothing when the site does not say. When investors disagree the later one in that order wins, since sites are slow to record an exit. Acquired and inactive companies stay in the company list with their label, but their jobs are not indexed. A listing that links an acquired company to its buyer's website is ignored.

`apps/sync/src/overrides.ts` holds corrections checked by hand: domains to fold into a company's main one, boards to give to one of several same-named companies, and statuses a site has wrong.

Only Y Combinator reports all four. What the others detail:

| Investor | Active | Public | Acquired | Inactive | Notes |
| --- | --- | --- | --- | --- | --- |
| Y Combinator | ✓ | ✓ | ✓ | ✓ |  |
| a16z, Greylock, Bessemer, Accel | ✓ | ✓ | ✓ |  |  |
| Lightspeed | ✓ | ✓ | ✓ |  | No status for about a quarter of its list |
| General Catalyst, Battery | ✓ | ✓ | ✓ |  | Battery's "Exited" and "Sold to" are left unmapped |
| Salesforce Ventures | ✓ | ✓ | ✓ |  | Exits read from each company's page; some say only "Private" |
| Insight Partners | ✓ |  |  |  | "Prior investment" does not say how it ended |
| Coatue | ✓ |  |  |  | "Exit" covers IPOs and acquisitions alike |
| Sequoia, GV, Bain Capital Ventures, Menlo, Khosla, Lux, Obvious, Craft |  | ✓ | ✓ |  | Exits only |
| Index Ventures |  | ✓ |  |  | Tickers only; acquirers are named without saying so |
| South Park Commons |  |  | ✓ |  | Other values are funding stages |
| 8VC |  |  |  |  | "Exited" only, without saying how |
| Founders Fund, Ribbit, Bedrock, Conviction, NVentures |  |  |  |  | No status at all |
| Thrive Capital, Threshold Ventures |  |  |  |  | Read from their job boards alone; no status at all |

## Deploying

`apps/web/alchemy.run.ts` declares the site: one Worker with the built client and the snapshot as its static assets.

```sh
pnpm --filter @portfolio/web run plan      # preview
pnpm run deploy                            # build and deploy
```

`.github/workflows/sync.yml` runs the gate, then the sync, and deploys every day. A push to `main` deploys too, with the snapshot the last sync kept in the Actions cache, and runs the sync only when there is none. It needs two repository secrets, `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`; to make them:

```sh
pnpm --filter @portfolio/web exec alchemy profile edit --add Cloudflare   # sign in to Cloudflare
pnpm --filter @portfolio/web exec alchemy provider cloudflare token       # prints a scoped API token
gh secret set CLOUDFLARE_API_TOKEN                                         # paste the token
gh secret set CLOUDFLARE_ACCOUNT_ID                                        # paste the account ID
```

`.github/workflows/ci.yml` runs the gate on every push and pull request.
