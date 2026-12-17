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
    ["Content Engineer", "marketing"],
    ["Technical Content Engineer", "marketing"],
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
    ["Forward Deployed Software Engineer", "sales"],
    ["Staff Software Engineer -Tax Setup", "engineering"],
    ["SoC Micro-Architect & RTL Designer", "engineering"],
    ["Director of Product Security", "engineering"],
    ["Senior Director, Product, Ads", "product"],
    ["Commercial Contracts Lawyer", "legal"],
    ["IT Support Specialist", "it"],
    ["Retail Sales Associate (Seattle Premium Outlets)", "retail"],
    ["Senior CNC Machinist - B Shift", "trades"],
    ["Staff SDET", "engineering"],
    ["Clinical QA Nurse (RN)", "clinical"],
    ["Community Health Worker - Long Beach", "clinical"],
    ["Head of AI (All Genders)", "engineering"],
    ["AI Platform Team Lead", "engineering"],
    ["Applied AI - Forward Deployed Engineer - Defense", "sales"],
    ["Product Marketer, AI Products", "marketing"],
    ["AI Silicon, Analog Mask Designer", "engineering"],
    ["Executive Business Partner", "operations"],
  ])("%s → %s", (title, fn) => {
    expect(classifyFunction(title)).toBe(fn);
  });

  it("falls back to the department", () => {
    expect(classifyFunction("Wizard", "Engineering")).toBe("engineering");
    expect(classifyFunction("Wizard")).toBeNull();
  });

  it("reads AI in a title or department as no function of its own", () => {
    expect(
      classifyFunction("AI Deployment Strategist", "Customer Experience")
    ).toBe("customer");
    expect(
      classifyFunction("Strategic Projects Lead", "Handshake AI")
    ).toBeNull();
  });

  it("reads an economist as research before an AI department", () => {
    expect(
      classifyFunction("Economist, Atlas Benchmarks", "Handshake AI")
    ).toBe("research");
  });
});
