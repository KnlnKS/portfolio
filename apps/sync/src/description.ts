import { oneLine } from "@portfolio/core/text";
import { isTag, isText } from "domhandler";
import type { ChildNode } from "domhandler";
import { parseDocument } from "htmlparser2";

const BLOCKS =
  /^(?:address|article|blockquote|body|div|dl|dd|dt|footer|h[1-6]|header|hr|html|li|main|ol|p|section|table|tbody|td|th|thead|tr|ul)$/u;
const HIDDEN =
  /^(?:button|form|head|iframe|img|input|noscript|script|style|svg|title)$/u;

const LINE_END = null;

export const textOf = (roots: readonly ChildNode[]) => {
  const lines: string[] = [];
  const unread: (ChildNode | typeof LINE_END)[] = roots.toReversed();
  while (unread.length > 0) {
    const node = unread.pop() ?? LINE_END;
    if (node === LINE_END) {
      lines.push("");
    } else if (isText(node) || (isTag(node) && node.name === "br")) {
      lines.push(`${lines.pop() ?? ""}${isText(node) ? node.data : " "}`);
    } else if (isTag(node) && !HIDDEN.test(node.name)) {
      if (BLOCKS.test(node.name)) {
        lines.push("");
        unread.push(LINE_END);
      }
      for (const child of node.children.toReversed()) {
        unread.push(child);
      }
    }
  }
  return lines.map(oneLine).filter(Boolean).join("\n");
};

const ESCAPED_TWICE = "&amp;#xa;";

export const plainText = (html: string) =>
  textOf(parseDocument(html.replaceAll(ESCAPED_TWICE, "<p>")).children);
