import { load } from "cheerio";
import { isTag, isText } from "domhandler";
import type { ChildNode } from "domhandler";
import { Option } from "effect";
import type { Markdown } from "effect/ui/html";

const BLOCKS =
  /^(?:address|article|blockquote|body|div|dl|dd|dt|footer|h[1-6]|header|hr|html|li|main|ol|p|section|table|tbody|td|th|thead|tr|ul)$/u;
const HIDDEN =
  /^(?:button|form|head|iframe|img|input|noscript|script|style|svg|title)$/u;
const HEADING = 3;
// A paragraph that is one short bold run is a heading in all but markup.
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

const length = (content: readonly Markdown.Inline[]): number =>
  content.reduce(
    (sum, inline) =>
      sum +
      ("value" in inline ? inline.value.length : 0) +
      ("content" in inline ? length(inline.content) : 0),
    0
  );

const paragraph = (content: Markdown.Inline[]): Markdown.Block[] => {
  const [only] = content;
  if (content.length === 0) {
    return [];
  }
  return content.length === 1 &&
    only?._tag === "Strong" &&
    length(only.content) < TITLE
    ? [{ _tag: "Heading", content: only.content, level: HEADING }]
    : [{ _tag: "Paragraph", content }];
};

// Postings are third-party HTML of every vintage. Reading them into a small
// document of headings, paragraphs and lists drops their styling and anything
// unsafe, and lets every description render in the site's own type.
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
  blocks: blocks(load(html).root().contents().toArray()),
});
