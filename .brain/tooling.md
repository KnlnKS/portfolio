# Tooling

## Lint rules that are off (`oxlint.config.ts`)

- `no-redeclare`: a Schema and its decoded type share one name by Effect convention.
- `unicorn/no-array-method-this-argument` and `unicorn/throw-new-error`: both misread Effect. `Schema.TaggedError()` is a class factory, and `Effect.map(effect, f)` is not `Array#map` with a `thisArg`.
- `max-classes-per-file`: Effect services, queries and commands are declared as classes.
- `typescript/promise-function-async`: the Effect diagnostics ban async functions; promises only cross at `Effect.promise`, which this rule would rewrite into one.
- `typescript/prefer-nullish-coalescing`: scraped fields are as often empty as absent, and `||` treats both alike.
- `no-bitwise` in `packages/core`: the snapshot format packs enums and investor sets into bitmasks.

## Lint rules of our own (`lint/`)

- `no-comments/no-comments`: source carries no prose comments; see the README beside this file.
- `no-comments/directive-reason`: a directive that silences a tool has to say why, after `--`.
- `effect-tests/no-manual-effect-runtime`: tests run Effects through `it.effect`, never `Effect.run*` or `ManagedRuntime.make`.
