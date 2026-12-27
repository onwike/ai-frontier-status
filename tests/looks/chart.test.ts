import { expect, test } from "vitest";
import { dataFor } from "../pages/scenarios.ts";
import { count, drawn } from "./drawn.ts";
import { wordsOf } from "./markup.ts";

test("only a wire that carries trouble has a dot", () => {
  expect(count(drawn("chart", "/", "cascade"), /<circle class="packet"/g)).toBe(3);
  expect(drawn("chart")).not.toContain("packet");
});

test("the platforms keep their order, whatever the catalog's is", () => {
  const data = dataFor("quiet");
  const another = { id: "new", name: "New", code: "NW", parts: [] };
  const platforms = [another, ...data.catalog.platforms.toReversed()];
  const page = drawn("chart", "/", { ...data, catalog: { ...data.catalog, platforms } });
  const rows = [...page.matchAll(/<li class="platform [^>]*data-node="([\w-]+)"/g)];
  expect(rows.map(([, id]) => id)).toEqual([
    "azure",
    "workos",
    "oracle-cloud",
    "cloudflare",
    "google-cloud",
    "aws",
    "new",
  ]);
});

test("an endpoint that is down keeps the arm of the probe, and a limited one has none", () => {
  const arms = (scenario: string) => count(drawn("chart", "/", scenario), /<svg class="arm/g);
  expect(arms("quiet") - arms("limited")).toBe(1);
});

test("the state of the last days shows without its colour too", () => {
  const page = drawn("chart", "/openai", "cascade");
  const all = page + drawn("chart", "/openai", "empty");
  const marks = [...all.matchAll(/<rect class="(\w+)" x="[\d.]+" y="(\d+)"/g)];
  const tops = new Map(marks.map(([, state = "", top]) => [state, top]));
  expect(Object.fromEntries(tops)).toEqual({ operational: "16", degraded: "0", unknown: "41" });
  expect(page).toContain('fill="url(#hatch-degraded)"');
});

test("a product's line says what it is, what it depends on and how it does", () => {
  const words = wordsOf(drawn("chart", "/providers", "cascade"));
  for (const line of [
    "API Developer platform Depends on Azure, AWS, Google Cloud, Oracle Cloud and Cloudflare Operational At risk",
    "DeepSeek Chat Consumer app Own infrastructure Operational",
  ]) {
    expect(words).toContain(line);
  }
});
