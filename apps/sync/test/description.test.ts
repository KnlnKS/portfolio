import { describe, expect, it } from "vitest";

import { plainText } from "../src/description.ts";

describe("plainText", () => {
  it("gives a line to each paragraph, heading and list item, whatever marks its words", () => {
    expect(
      plainText(
        "<h2>You</h2><ul><li><b>7+</b> years of <a href='https://example.com'><em>real</em> work</a></li><li><p>Ship 7</p><p>years on</p></li></ul>Kind<br>too"
      )
    ).toBe("You\n7+ years of real work\nShip 7\nyears on\nKind too");
  });

  it("reads every item of a list nested in another, as Lever sends them", () => {
    expect(
      plainText(
        "<h3>Requirements</h3><ul><ul><li>7+ years</li><li>SaaS</li></ul></ul>"
      )
    ).toBe("Requirements\n7+ years\nSaaS");
  });

  it("starts a line at a line break escaped twice, as Workday sends some", () => {
    expect(plainText("Pay ranges.&amp;#xa;&amp;#xa;NY: $69,800")).toBe(
      "Pay ranges.\nNY: $69,800"
    );
  });

  it("drops scripts, styles and empty blocks, and folds whitespace", () => {
    expect(
      plainText(`
        <div><p>  We build
        <b>rockets</b> &amp; software.<br><br></p></div>
        <script>alert(1)</script><style>p{}</style><li> </li>Outro
      `)
    ).toBe("We build rockets & software.\nOutro");
  });

  it("reads a page nested deeper than calls can go", () => {
    const deep = 20_000;
    expect(
      plainText(`${"<div>".repeat(deep)}Deep${"</div>".repeat(deep)}`)
    ).toBe("Deep");
  });
});
