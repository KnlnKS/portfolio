import { oneLine } from "@portfolio/core/text";
import { isTag, isText } from "domhandler";
import type { ChildNode } from "domhandler";
import { parseDocument } from "htmlparser2";

const BLOCKS =
  /^(?:address|article|blockquote|body|div|dl|dd|dt|footer|h[1-6]|header|hr|html|li|main|ol|p|section|table|tbody|td|th|thead|tr|ul)$/u;
const HIDDEN =
  /^(?:button|form|head|iframe|img|input|noscript|script|style|svg|title)$/u;

const linesOf = (nodes: readonly ChildNode[], lines: string[]) => {
  for (const node of nodes) {
    if (isText(node) || (isTag(node) && node.name === "br")) {
      lines.push(`${lines.pop() ?? ""}${isText(node) ? node.data : " "}`);
    } else if (isTag(node) && !HIDDEN.test(node.name)) {
      const block = BLOCKS.test(node.name);
      if (block) {
        lines.push("");
      }
      linesOf(node.children, lines);
      if (block) {
        lines.push("");
      }
    }
  }
  return lines;
};

const ESCAPED_TWICE = "&amp;#xa;";

export const plainText = (html: string) =>
  linesOf(parseDocument(html.replaceAll(ESCAPED_TWICE, "<p>")).children, [])
    .map(oneLine)
    .filter(Boolean)
    .join("\n");
