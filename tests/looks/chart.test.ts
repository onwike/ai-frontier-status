import { expect, test } from "vitest";
import { count, drawn } from "./drawn.ts";

test("only a wire that carries trouble has a dot", () => {
  expect(count(drawn("chart", "/", "cascade"), /<circle class="packet"/g)).toBe(3);
  expect(drawn("chart")).not.toContain("packet");
});

test("an endpoint that is down keeps the arm of the probe, and a limited one has none", () => {
  const arms = (scenario: string) => count(drawn("chart", "/", scenario), /<svg class="arm/g);
  expect(arms("quiet") - arms("limited")).toBe(1);
});

test("the state of the last days shows without its colour too", () => {
  const page = drawn("chart", "/openai", "cascade");
  const marks = [...page.matchAll(/<rect class="(\w+)" x="[\d.]+" y="(\d+)"/g)];
  const heights = new Map(marks.map(([, state = "", top]) => [state, top]));
  expect(Object.fromEntries(heights)).toEqual({ operational: "16", degraded: "0" });
  expect(page).toContain('fill="url(#hatch-degraded)"');
});
