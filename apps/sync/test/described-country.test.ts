import { describe, expect, it } from "@effect/vitest";

import { describedCountry } from "../src/described-country.ts";

describe("describedCountry", () => {
  it.each([
    "Candidates must be authorized to work in the United States without sponsorship.",
    "Proof of eligibility to work in the U.S. is required.",
    "You hold the right to legally work in the USA",
    "This is a fully remote position that can be based anywhere in the United States.",
    "Must be located in the US and available during business hours.",
    "This role is open to candidates residing in the continental United States",
    "Location: Remote, anywhere in the US",
    "This role is remote within the United States.",
    "Applicants must be physically based in the contiguous U.S.",
    "Candidates must be physically present in the United States",
  ])("reads where a posting hires in %j", (sentence) => {
    expect(describedCountry(sentence)).toBe("United States");
  });

  it.each([
    "This role is open to candidates based in the US, UK and Canada.",
    "You can be based anywhere in the US or Canada: must be based in the US or Canada.",
    "You must hold a right to work in United States, Philippines or United Kingdom.",
    "For candidates based in the United States, the expected range is $100,000.",
    "If applicants are located in the U.S. they need no visa.",
    "The manager for this role is located in the U.S. on the East Coast.",
    "The range for this role's level is for residents of the United States only.",
    "Our role is simple. We are based in the United States.",
    "Join us and work with customers in the United States.",
    "Candidates must be based in Germany.",
  ])("reads no one country in %j", (sentence) => {
    expect(describedCountry(sentence)).toBeNull();
  });
});
