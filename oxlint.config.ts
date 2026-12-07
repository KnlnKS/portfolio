import { defineConfig } from "oxlint";
import core from "ultracite/oxlint/core";

export default defineConfig({
  extends: [core],
  ignorePatterns: [
    ...(core.ignorePatterns ?? []),
    "**/dist/**",
    "**/public/data/**",
  ],
  jsPlugins: ["./lint/no-comments.ts", "./lint/effect-tests.ts"],
  options: { typeAware: true },
  overrides: [
    {
      files: ["packages/core/src/**"],
      rules: { "no-bitwise": "off" },
    },
    {
      files: ["**/*.test.ts"],
      rules: { "effect-tests/no-manual-effect-runtime": "error" },
    },
  ],
  rules: {
    "max-classes-per-file": "off",
    "no-comments/directive-reason": "error",
    "no-comments/no-comments": "error",
    "no-redeclare": "off",
    "prefer-named-capture-group": "off",
    "typescript/prefer-nullish-coalescing": "off",
    "typescript/promise-function-async": "off",
    "typescript/strict-boolean-expressions": "off",
    "unicorn/no-array-method-this-argument": "off",
    "unicorn/throw-new-error": "off",
  },
});
