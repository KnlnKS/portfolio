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
    ["Senior Design Verification Engineer", "engineering"],
    ["Growth Engineer", "engineering"],
    ["Senior RF Communications Engineer, Space", "engineering"],
    ["Product Compliance Engineer", "engineering"],
    ["Security Operations Analyst", "engineering"],
    ["Chief Information Security Officer", "engineering"],
    ["Physical Security Specialist", "operations"],
    ["Senior Industrial Security Analyst", "operations"],
    ["Hardware Design Engineer", "engineering"],
    ["Security Officer I (Armed)", "operations"],
    ["Psychiatric Nurse Practitioner (PMHNP)", "clinical"],
    ["Board Certified Behavior Analyst (BCBA)", "clinical"],
    ["Urgent Care Medical Assistant", "clinical"],
    ["Senior Clinical Data Engineer", "data"],
  ])("%s → %s", (title, fn) => {
    expect(classifyFunction(title)).toBe(fn);
  });

  it("falls back to the department", () => {
    expect(classifyFunction("Wizard", "Engineering")).toBe("engineering");
    expect(classifyFunction("Wizard")).toBeNull();
  });
});
