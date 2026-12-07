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

## Commands

```sh
pnpm install
pnpm sync                        # full sync into apps/web/public/data
pnpm dev                         # the site at http://localhost:5173
pnpm check && pnpm test          # typecheck, lint, tests (also the commit hook)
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
- **Job boards** live in `apps/sync/src/ats`: Greenhouse, Lever, Ashby, Rippling and Workday. `detect.ts` finds a company's board from those hints, then its website, then by guessing a board id and checking who owns it.

A company appears with jobs only when one of those five boards is found for it. Workday sits behind a bot wall that turns away most automated requests, so few Workday boards are indexed.

## Deploying

`apps/web/alchemy.run.ts` declares the site: one Worker with the built client and the snapshot as its static assets.

```sh
pnpm --filter @portfolio/web run plan      # preview
pnpm run deploy                            # build and deploy
```

`.github/workflows/sync.yml` runs the sync and deploys every day. It needs two repository secrets, `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.
