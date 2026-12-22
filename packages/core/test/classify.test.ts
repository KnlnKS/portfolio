import { describe, expect, it } from "@effect/vitest";

import { classifyFunction, describedWorkplace } from "../src/classify.ts";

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
    ["Business Analyst, Payments", "operations"],
    ["Statistical Analyst", "data"],
    ["Analyst Relations Manager", "marketing"],
    ["Senior Brand Designer", "design"],
    ["Senior Design Reliability Engineer", "engineering"],
    ["Head of People", "people"],
    ["People Business Partner", "people"],
    ["Accounts Payable Analyst", "finance"],
    ["AI Deployment Strategist", "customer"],
    ["Enterprise Renewals Manager", "sales"],
    ["Virtual Speech-Language Pathologist (SLP)", "clinical"],
    ["Sous Chef", "retail"],
    ["Lead VFX Artist", "design"],
    ["Computational Biologist", "research"],
    ["Strategic Sourcing Manager", "operations"],
    ["Vehicle Safety - Occupant Protection Engineer", "engineering"],
    ["Tech Lead - Trading Squad", "engineering"],
    ["Talent Community Manager", "people"],
    ["Director, Talent Network", "people"],
    ["Software Engineer, Data Pipelines", "engineering"],
  ])("%s → %s", (title, fn) => {
    expect(classifyFunction(title)).toBe(fn);
  });

  it.each([
    "Talent Pool",
    "Engineering Talent Community",
    "Software Engineer - Open Application",
    "Sales Development Representative (Future Opportunities)",
    "Future Engineering Opportunities",
    "General Interest Form",
    "Don’t See Your Role?",
    "Didn't find your dream position ?!",
    "Not seeing a role that fits you?",
    "Expression of Interest: Sales Representative",
    "Join our team!",
    "Banco de Talentos | Estágio",
    "Initiativbewerbung (m/w/d)",
  ])("reads %s as an open call, whatever its department", (title) => {
    expect(classifyFunction(title, "Engineering")).toBe("general");
  });

  it("falls back to the department", () => {
    expect(classifyFunction("Wizard", "Engineering")).toBe("engineering");
    expect(classifyFunction("Wizard")).toBeNull();
  });

  it("reads AI in a title or department as no function of its own", () => {
    expect(classifyFunction("AI Strategist", "Customer Experience")).toBe(
      "customer"
    );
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

describe("describedWorkplace", () => {
  it("reads days in the office, or a hybrid policy, as hybrid", () => {
    expect(
      [
        "We operate on a hybrid model with a minimum of two days per week at office locations.",
        "This is a hybrid remote position.",
        "Location-based hybrid policy: we expect staff in an office at least 25% of the time.",
        "In-person attendance is expected at least 3 days per week.",
        "This role is hybrid out of our Austin office.",
        "Redwood City, CA (Hybrid)",
        "While we are remote-first, this role asks for three days a week in our office.",
      ].map(describedWorkplace)
    ).toStrictEqual(Array.from({ length: 7 }, () => "hybrid"));
  });

  it("reads a role open to anywhere in a country as remote", () => {
    expect(
      [
        "Location: Remote | Travel: 10%",
        "We are a remote-first company.",
        "Our team is fully distributed.",
        "This role can be held from one of our US hubs or remotely in the United States.",
      ].map(describedWorkplace)
    ).toStrictEqual(Array.from({ length: 4 }, () => "remote"));
  });

  it("says nothing of a perk, a denial or another sense of the words", () => {
    expect(
      [
        "Up to four weeks per year of fully remote work!",
        "Hybrid or remote work will not be considered.",
        "This position requires a hybrid mastery of Linux and hardware.",
        "Support people working remotely.",
      ].map(describedWorkplace)
    ).toStrictEqual(Array.from({ length: 4 }, () => null));
  });
});
