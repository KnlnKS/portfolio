import { Markdown } from "effect/ui/html";
import { describe as suite, expect, it } from "vitest";

import { describe } from "../src/description.ts";

// A compact rendering of the document, enough to assert on its structure.
const inline = (content: readonly Markdown.Inline[]): string =>
  content
    .map((node) => {
      if (node._tag === "Text") {
        return node.value;
      }
      if (node._tag === "Link") {
        return `[${inline(node.content)}](${node.url})`;
      }
      if (node._tag === "Strong" || node._tag === "Emphasis") {
        return `${node._tag === "Strong" ? "**" : "_"}${inline(node.content)}${node._tag === "Strong" ? "**" : "_"}`;
      }
      return node._tag === "HardBreak" ? "⏎" : "";
    })
    .join("");

const outline = (blocks: readonly Markdown.Block[]): string[] =>
  blocks.flatMap((block) => {
    if (block._tag === "List") {
      return block.items.flatMap((item) =>
        outline(item.blocks).map((line) => `- ${line}`)
      );
    }
    if (block._tag === "Heading" || block._tag === "Paragraph") {
      return [
        `${block._tag === "Heading" ? "# " : ""}${inline(block.content)}`,
      ];
    }
    return [];
  });

const read = (html: string) => outline(describe(html).blocks);

suite("describe", () => {
  it("keeps structure and drops styling, scripts and wrappers", () => {
    expect(
      read(`
        <div class="intro"><div><h1 style="color:red">About <span>us</span></h1>
        <p>We build <b>rockets</b> &amp; <em>software</em>.<br><br></p></div></div>
        <script>alert(1)</script><style>p{}</style>
        <ul><li><p>Ship <a href="https://example.com/x" onclick="x()">things</a></p></li><li> </li><li>Learn</li></ul>
      `)
    ).toStrictEqual([
      "# About us",
      "We build **rockets** & _software_.",
      "- Ship [things](https://example.com/x)",
      "- Learn",
    ]);
  });

  it("splits loose text around blocks into paragraphs", () => {
    expect(read("Intro<div>Body</div>Outro<br>more")).toStrictEqual([
      "Intro",
      "Body",
      "Outro⏎more",
    ]);
  });

  it("promotes a bold-only paragraph to a heading", () => {
    expect(read("<p><strong>What you'll do</strong></p>")).toStrictEqual([
      "# What you'll do",
    ]);
  });

  it("unwraps links that are not plain web or mail addresses", () => {
    expect(
      read(`<p><a href="javascript:alert(1)">Apply</a></p>`)
    ).toStrictEqual(["Apply"]);
  });

  it("round-trips through the document schema", () => {
    const document = describe("<ol><li>One</li></ol><p>Two</p>");
    expect(
      Markdown.decodeDocument(Markdown.encodeDocument(document))
    ).toStrictEqual(document);
  });
});
