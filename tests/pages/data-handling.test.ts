import { expect, test } from "vitest";
import { STALE_AFTER_MINUTES } from "../../src/domain/freshness.ts";
import { inWords } from "../../src/domain/posture.ts";
import { FAILED_PROBES_FOR_DOWN } from "../../src/domain/probes.ts";
import { dataHandling } from "../../src/pages/data-handling.ts";
import { SLOT_MS } from "../../src/pages/data.ts";
import { SEED_CATALOG } from "../../src/seed-catalog.ts";

const SECTIONS = dataHandling(SEED_CATALOG);
const linesOf = (id: string) => {
  const section = SECTIONS.find((one) => one.id === id);
  return [...(section?.text ?? []), ...(section?.rules ?? [])].join("\n");
};

test("the page has its sections in order", () => {
  expect(SECTIONS.map(({ heading }) => heading)).toEqual([
    "Sources",
    "Status rules",
    "Probe classes",
    "Figures",
    "Contact pipeline",
    "Retention",
  ]);
});

test("every platform of the board stands there with what the board reads from it", () => {
  const terms = SECTIONS[0]?.terms ?? [];
  expect(terms.map(({ name }) => name)).toEqual(SEED_CATALOG.platforms.map(({ name }) => name));
  const [first, ...others] = SEED_CATALOG.platforms;
  const without = dataHandling({ ...SEED_CATALOG, platforms: others })[0]?.terms ?? [];
  expect(without.map(({ name }) => name)).not.toContain(first?.name);
});

test("the rules give the numbers that the board works with", () => {
  const minutes = String(SLOT_MS / 60_000);
  expect(linesOf("sources")).toContain(`every ${minutes} minutes a probe sends one`);
  const stale = `Any reading older than ${String(STALE_AFTER_MINUTES)} minutes shows as Unknown.`;
  expect(linesOf("status-rules")).toContain(stale);
  const failed = inWords(FAILED_PROBES_FOR_DOWN);
  expect(linesOf("status-rules")).toContain(`a server error on ${failed} consecutive probes.`);
});

test("the page says what the contact pipeline shows, and from when on", () => {
  expect(linesOf("contact-pipeline").split("\n")).toEqual([
    "The public pipeline stays hidden until the first request reaches the server.",
    "The pipeline shows only the stages and their timings, so names, addresses and message content stay private.",
  ]);
});
