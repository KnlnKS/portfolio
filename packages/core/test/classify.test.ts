import { describe, expect, it } from "@effect/vitest";

import { classifyFunction } from "../src/classify.ts";

describe("classifyFunction", () => {
  it.each([
    ["Senior Software Engineer, Payments", "engineering"],
    ["Solutions Engineer", "sales"],
    ["Product Manager, Growth", "product"],
    ["Senior Product Manager", "product"],
    ["Engineering Manager", "engineering"],
    ["VP of Marketing", "marketing"],
    ["Data Scientist Intern", "data"],
    ["Research Scientist", "research"],
    ["Staff Product Designer", "design"],
    ["Customer Success Manager", "customer"],
    ["General Counsel", "legal"],
  ])("%s → %s", (title, fn) => {
    expect(classifyFunction(title)).toBe(fn);
  });

  it("falls back to the department", () => {
    expect(classifyFunction("Wizard", "Engineering")).toBe("engineering");
    expect(classifyFunction("Wizard")).toBeNull();
  });
});
