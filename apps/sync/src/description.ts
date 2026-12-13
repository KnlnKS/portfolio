import { isTag, isText } from "domhandler";
import type { ChildNode } from "domhandler";
import { Option } from "effect";
import type { Markdown } from "effect/ui/html";
import { parseDocument } from "htmlparser2";

const BLOCKS =
  /^(?:address|article|blockquote|body|div|dl|dd|dt|footer|h[1-6]|header|hr|html|li|main|ol|p|section|table|tbody|td|th|thead|tr|ul)$/u;
const HIDDEN =
  /^(?:button|form|head|iframe|img|input|noscript|script|style|svg|title)$/u;
const HEADING = 3;
const TITLE = 80;

const none = Option.none();

const inlines = (nodes: readonly ChildNode[]): Markdown.Inline[] =>
  nodes.flatMap((node): Markdown.Inline[] => {
    if (isText(node)) {
      return [{ _tag: "Text", value: node.data.replaceAll(/\s+/gu, " ") }];
    }
    if (!isTag(node) || HIDDEN.test(node.name)) {
      return [];
    }
    if (node.name === "br") {
      return [{ _tag: "HardBreak" }];
    }
    const content = inlines(node.children);
    const url = node.attribs.href ?? "";
    if (node.name === "a" && /^https?:|^mailto:/u.test(url)) {
      return [{ _tag: "Link", content, title: none, url }];
    }
    if (node.name === "b" || node.name === "strong") {
      return [{ _tag: "Strong", content }];
    }
    return node.name === "i" || node.name === "em"
      ? [{ _tag: "Emphasis", content }]
      : content;
  });

const blank = (inline: Markdown.Inline | undefined): boolean =>
  inline !== undefined &&
  (inline._tag === "HardBreak" ||
    (inline._tag === "Text" && inline.value.trim() === "") ||
    ("content" in inline && inline.content.every(blank)));

const trimmed = (content: readonly Markdown.Inline[]) => {
  const kept = content.filter(
    (inline, at) =>
      !(inline._tag === "HardBreak" && content[at - 1]?._tag === "HardBreak")
  );
  while (blank(kept[0])) {
    kept.shift();
  }
  while (blank(kept.at(-1))) {
    kept.pop();
  }
  return kept;
};

const inlineText = (content: readonly Markdown.Inline[]): string =>
  content
    .map((inline) => {
      if (inline._tag === "Text" || inline._tag === "InlineCode") {
        return inline.value;
      }
      return "content" in inline ? inlineText(inline.content) : " ";
    })
    .join("");

const paragraph = (content: Markdown.Inline[]): Markdown.Block[] => {
  const [only] = content;
  if (content.length === 0) {
    return [];
  }
  return content.length === 1 &&
    only?._tag === "Strong" &&
    inlineText(only.content).length < TITLE
    ? [{ _tag: "Heading", content: only.content, level: HEADING }]
    : [{ _tag: "Paragraph", content }];
};

const blocks = (nodes: readonly ChildNode[]): Markdown.Block[] => {
  const out: Markdown.Block[] = [];
  let run: ChildNode[] = [];
  const flush = () => {
    out.push(...paragraph(trimmed(inlines(run))));
    run = [];
  };

  for (const node of nodes) {
    if (!isTag(node) || !BLOCKS.test(node.name)) {
      run.push(node);
      continue;
    }
    flush();
    if (/^h\d$/u.test(node.name)) {
      const content = trimmed(inlines(node.children));
      if (content.length > 0) {
        out.push({ _tag: "Heading", content, level: HEADING });
      }
    } else if (node.name === "ul" || node.name === "ol") {
      const [first, ...rest] = node.children
        .filter((child) => isTag(child) && child.name === "li")
        .map((item) => ({
          _tag: "ListItem" as const,
          blocks: blocks(isTag(item) ? item.children : []),
          checked: none,
        }))
        .filter((item) => item.blocks.length > 0);
      if (first) {
        out.push({
          _tag: "List",
          isOrdered: node.name === "ol",
          items: [first, ...rest],
          startNumber: none,
        });
      }
    } else {
      out.push(...blocks(node.children));
    }
  }
  flush();
  return out;
};

export const describe = (html: string): Markdown.Document => ({
  blocks: blocks(parseDocument(html).children),
});

const blockText = (content: readonly Markdown.Block[]): string =>
  content
    .map((block) => {
      if (block._tag === "List") {
        return block.items.map((item) => blockText(item.blocks)).join("\n");
      }
      return "content" in block ? inlineText(block.content) : "";
    })
    .join("\n");

export const plainText = (document: Markdown.Document) =>
  blockText(document.blocks);
