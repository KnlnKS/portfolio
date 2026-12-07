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
