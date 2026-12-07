import { defineConfig } from "oxlint";
import core from "ultracite/oxlint/core";

export default defineConfig({
  extends: [core],
  ignorePatterns: [
    ...(core.ignorePatterns ?? []),
    "**/dist/**",
    "**/public/data/**",
  ],
  options: { typeAware: true },
  rules: {
    // A Schema and its decoded type share one name by Effect convention.
    "no-redeclare": "off",
    // Both misread Effect: `Schema.TaggedError()` is a class factory and
    // `Effect.map(effect, f)` is not `Array#map` with a `thisArg`.
    "unicorn/no-array-method-this-argument": "off",
    "unicorn/throw-new-error": "off",
    // Effect services, queries and commands are declared as classes.
    "max-classes-per-file": "off",
    // The Effect fence bans async functions; promises only cross at
    // `Effect.promise`, which this rule would rewrite into one.
    "typescript/promise-function-async": "off",
    // Scraped fields are as often empty as absent; `||` treats both alike.
    "typescript/prefer-nullish-coalescing": "off",
    "prefer-named-capture-group": "off",
    "typescript/strict-boolean-expressions": "off",
  },
  overrides: [
    {
      // The snapshot format packs enums and investor sets into bitmasks.
      files: ["packages/core/src/**"],
      rules: { "no-bitwise": "off" },
    },
  ],
});
