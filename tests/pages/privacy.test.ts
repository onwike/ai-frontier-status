import { expect, test } from "vitest";
import { privacyPolicy } from "../../src/pages/privacy.ts";

const { sections } = privacyPolicy({ name: "Sam Sample" });

test("the policy has its sections in order", () => {
  expect(sections.map(({ heading }) => heading)).toEqual([
    "Operator",
    "Contact messages",
    "Request pipeline",
    "Your browser",
    "Companies that receive data",
    "Retention",
    "Your rights",
    "Do Not Track",
  ]);
});

test("the policy names the operator and the way to reach them", () => {
  const line = "For anything about your personal data, use the contact form.";
  expect(sections[0]?.text).toEqual(["Sam Sample", line]);
  expect(privacyPolicy({}).sections[0]?.text).toEqual([line]);
});

test("the policy names every company that receives data", () => {
  const companies = sections.find(({ id }) => id === "companies");
  expect(companies?.lists?.flatMap(({ terms }) => terms.map(({ name }) => name))).toEqual([
    "Cloudflare",
    "Resend",
    "Google",
  ]);
  expect(companies?.closing).toMatch(/^All three companies/);
});
