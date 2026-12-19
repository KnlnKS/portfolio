import { definePlugin, defineRule } from "@oxlint/plugins";
import type { ESTree } from "@oxlint/plugins";

const DIRECTIVE =
  /^\s*(?:(?:oxlint|eslint)-(?:disable|enable)|@ts-(?:expect-error|ignore|nocheck)|@effect-diagnostics|@vitest-environment|oxfmt-ignore|prettier-ignore|(?:v8|c8|istanbul) ignore)\b/u;
const REASON = / -- \S/u;
const TRIPLE_SLASH = /^\/\s*<(?:reference|amd-)/u;
const SAFETY = /^ SAFETY: \S/u;

const isDirective = ({ value }: ESTree.Comment) => DIRECTIVE.test(value);

const isConst = (type: ESTree.TSType) =>
  type.type === "TSTypeReference" &&
  type.typeName.type === "Identifier" &&
  type.typeName.name === "const";

const noComments = defineRule({
  create(context) {
    const startsAnAssertion = new Set<number>();
    const assertion = (node: ESTree.Node) => {
      for (
        let current: ESTree.Node | null = node;
        current;
        current = current.parent
      ) {
        startsAnAssertion.add(current.loc.start.line);
      }
    };
    return {
      "Program:exit"() {
        for (const comment of context.sourceCode.getAllComments()) {
          const vouchesForAnAssertion =
            comment.type === "Line" &&
            SAFETY.test(comment.value) &&
            startsAnAssertion.has(comment.loc.end.line + 1);
          if (
            !vouchesForAnAssertion &&
            !isDirective(comment) &&
            !TRIPLE_SLASH.test(comment.value)
          ) {
            context.report({
              loc: comment.loc,
              message:
                "Comment in source. A reason belongs in a name, a test or the commit message, and knowledge about other people's systems in .brain/. Fix: delete the comment and move what it says to one of those.",
            });
          }
        }
      },
      TSAsExpression(node) {
        if (!isConst(node.typeAnnotation)) {
          assertion(node);
        }
      },
      TSNonNullExpression: assertion,
      TSTypeAssertion: assertion,
    };
  },
});

const directiveReason = defineRule({
  create: (context) => ({
    "Program:exit"() {
      for (const comment of context.sourceCode.getAllComments()) {
        if (isDirective(comment) && !REASON.test(comment.value)) {
          context.report({
            loc: comment.loc,
            message:
              "Directive without a reason. A silenced check is a decision the next reader has to take on trust. Fix: append ` -- ` and why the check is wrong here.",
          });
        }
      }
    },
  }),
});

export default definePlugin({
  meta: { name: "no-comments" },
  rules: { "directive-reason": directiveReason, "no-comments": noComments },
});
