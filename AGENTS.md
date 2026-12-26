# Working in this repository

Portfolio is a job board for venture-backed companies. `apps/sync` records investors' companies and their job boards in `companies/` daily, and reads those boards into a static snapshot hourly; `apps/web` serves it from a Cloudflare Worker; `packages/core` is the snapshot format and the search both sides share. [README.md](README.md) explains the product. [.brain/](.brain/README.md) holds what the code cannot say: how other people's sites behave, and decisions whose reason is a measurement.

## The gate

```sh
pnpm fix     # format, apply safe lint fixes
pnpm gate    # typecheck, tests and build for every package, lint for the repo
```

The commit hook and CI run `pnpm gate`. Nothing merges or deploys without it. A cached run takes under a second, so run it often.

## Rules

- **No comments in source.** A reason goes in a name, a test, or the commit message. Knowledge about systems outside this repository goes in `.brain/`, under the module it is about. The lint enforces this; a tool directive needs `--` and a reason.
- **Effect throughout.** No `async`, no `new Promise`, no `try`/`catch` around effects, no global `fetch`, `console`, `Date`, timers or randomness, no Node built-ins outside Effect's platform services. The typecheck reports these as errors.
- **Schema at every boundary.** Whatever comes from the network, the disk or the URL is decoded by a Schema before it is used. A cached file that no longer decodes is dropped and fetched again.
- **Speed is a feature.** The Worker never opens an index: it renders from the first-page JSON and company shards the sync wrote. The browser downloads each index once and answers every search locally. Keep server-only imports out of modules the browser loads, and watch the bundle size the build prints.
- **Nothing is kept for compatibility.** There is no migration and no old format to read. Change the snapshot or a cache shape freely and run the sync again.
- **Dependencies are pinned** to exact versions.

## Where things go

| Adding | Goes in |
| --- | --- |
| A page | `apps/web/src/features/<page>/page.ts`, its data in `query.ts` beside it |
| Something two pages share | `apps/web/src/` (`routes.ts`, `catalog.ts`, `data.ts`) |
| A colour, a type size or a spacing step | `apps/web/src/ui/tokens.css` |
| A control, list or page part two pages draw | `apps/web/src/ui/` (`controls.ts`, `lists.ts`, `page.ts`, styled by the `.css` files beside them) |
| An investor | one file in `apps/sync/src/vc`, registered in `registry.ts` |
| A job board | one file in `apps/sync/src/ats`, registered in `registry.ts` |
| A correction checked by hand | `companies/<domain>.json`, under `override`; a website a firm's page lacks, `apps/sync/src/overrides.ts` |
| A logo Google has no icon for, or one that cannot be seen on white | `apps/sync/logos/<domain>.webp` |
| Anything the sync writes and the site reads | `packages/core` |

Before writing a helper, look for it in `vc/connector.ts`, `ats/connector.ts`, `ats/stated-pay.ts`, `http.ts` and `packages/core/src/text.ts`.

## Tests

- Use `@effect/vitest`. An Effect is tested with `it.effect`; the lint rejects `Effect.run*` in tests.
- Prefer a property to examples wherever a simpler model exists: generate inputs from Schemas with `it.prop` or `it.effect.prop` and compare against the obvious slow version. Options are `{ arbitrary: { runs, size } }`. Generated lists are short by default, so raise `size` when a behaviour needs many rows, and draw ids and amounts from small pools so boundaries and collisions actually occur.
- No test touches the network or shares state. Sync tests take an in-memory store and a scripted HTTP client from `apps/sync/test/support.ts`; web tests take a scripted site from `apps/web/test/support.ts`.
- Plant a bug before trusting a test: break the line it guards, watch it fail, restore the line. A test that survives the bug is rewritten or deleted.
- Do not test what the types already guarantee, or wiring with no decision in it.

## Commits

One concern per commit. The subject says in plain words what is now true; the body says why, and what was measured or found. Messages in our own lint rules and thrown errors follow one shape: what is wrong, why it matters, then `Fix:` and what to do.
