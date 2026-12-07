import { describe, expect, it } from "@effect/vitest";

import { classifyFunction, classifyLevel } from "../src/classify.ts";

describe("classifiers", () => {
  it.each([
    ["Senior Software Engineer, Payments", "engineering", "senior"],
    ["Solutions Engineer", "sales", "mid"],
    ["Product Manager, Growth", "product", "mid"],
    ["Senior Product Manager", "product", "senior"],
    ["Engineering Manager", "engineering", "manager"],
    ["VP of Marketing", "marketing", "executive"],
    ["Data Scientist Intern", "data", "intern"],
    ["Research Scientist", "research", "mid"],
    ["Staff Product Designer", "design", "staff"],
    ["Customer Success Manager", "customer", "mid"],
    ["General Counsel", "legal", "mid"],
  ])("%s → %s / %s", (title, fn, level) => {
    expect(classifyFunction(title)).toBe(fn);
    expect(classifyLevel(title)).toBe(level);
  });

  it("falls back to the department", () => {
    expect(classifyFunction("Wizard", "Engineering")).toBe("engineering");
    expect(classifyFunction("Wizard")).toBeNull();
  });
});
