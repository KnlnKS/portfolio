import { definePlugin, defineRule } from "@oxlint/plugins";

const noManualEffectRuntime = defineRule({
  create: (context) => ({
    CallExpression({ callee }) {
      if (
        callee.type === "MemberExpression" &&
        callee.object.type === "Identifier" &&
        callee.property.type === "Identifier" &&
        ((callee.object.name === "Effect" &&
          callee.property.name.startsWith("run")) ||
          (callee.object.name === "ManagedRuntime" &&
            callee.property.name === "make"))
      ) {
        context.report({
          message: `${callee.object.name}.${callee.property.name} in a test. it.effect supplies the runtime, the test clock and the scope, and reports a failure as its cause. Fix: write the test with it.effect from @effect/vitest and yield the effect.`,
          node: callee,
        });
      }
    },
  }),
});

export default definePlugin({
  meta: { name: "effect-tests" },
  rules: { "no-manual-effect-runtime": noManualEffectRuntime },
});
