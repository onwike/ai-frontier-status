import { describe, expect, test } from "vitest";
import { count, drawn } from "./drawn.ts";
import { wordsOf } from "./markup.ts";

describe("the map", () => {
  test("has a wire for each link, with a dot that runs along it", () => {
    const page = drawn("orbit", "/", "cascade");
    const links = [...page.matchAll(/class="node[^>]*data-links="([^"]*)"/g)].map(
      ([, ids = ""]) => ids.split(" ").filter(Boolean).length,
    );
    const ofProviders = links.slice(0, 8).reduce((sum, some) => sum + some, 0);
    expect(count(page, /<path class="wire/g)).toBe(ofProviders + 1);
    expect(count(page, /<circle class="packet (troubled)?"/g)).toBe(ofProviders);
    expect(count(page, /<circle class="packet troubled"/g)).toBe(3);
  });

  test("bends each wire the shorter way round the middle", () => {
    const wires = drawn("orbit").matchAll(/class="wire[^>]* d="M([\d. ]+)Q([\d. ]+)"/g);
    const sides = [...wires].map(([, start = "", rest = ""]) => {
      const [sx = 0, sy = 0, bx = 0, by = 0, ex = 0, ey = 0] = `${start} ${rest}`
        .split(" ")
        .map((part) => Number(part) - 400);
      // The bend lies on the same side of the middle as both ends, or square to them.
      return Math.min(sx * bx + sy * by, ex * bx + ey * by);
    });
    expect(sides).toHaveLength(19);
    expect(Math.min(...sides)).toBeGreaterThan(-100);
  });

  test("draws the wires with trouble over the others", () => {
    const page = drawn("orbit", "/", "cascade");
    const last = page.lastIndexOf('<path class="wire " pathLength');
    expect(last).toBeGreaterThan(0);
    expect(page.indexOf('<path class="wire troubled"')).toBeGreaterThan(last);
  });

  test("leads from the probe to every provider that it asks, and only faintly to a limited one", () => {
    const probes = (scenario: string) => {
      const page = drawn("orbit", "/", scenario);
      return [
        count(page, /<path class="probe[^>]*data-from/g),
        count(page, /<path class="probe limited"/g),
        count(page, /<circle class="packet probing"/g),
      ];
    };
    expect(probes("quiet")).toEqual([7, 0, 7]);
    expect(probes("limited")).toEqual([7, 1, 6]);
  });

  test("names its groups and says what each node is", () => {
    const page = drawn("orbit", "/", "cascade");
    expect(page).toContain('<ul class="nodes" aria-label="Providers">');
    expect(page).toContain('<ul class="nodes inner" aria-label="Cloud platforms">');
    expect(page).toContain(
      'aria-label="Cloudflare, degraded since 1:10 PM. Shows which providers run on it."',
    );
  });
});

test("the ring of the last days shows a day with trouble without its colour too", () => {
  const page = drawn("orbit", "/openai", "cascade");
  const days = [...page.matchAll(/<path class="(\w+)" d="M[^"]+" stroke-width="(\d+)"/g)];
  expect(days).toHaveLength(30);
  expect(Object.fromEntries(days.map(([, state = "", width]) => [state, width]))).toEqual({
    operational: "12",
    degraded: "18",
  });
  expect(page).toContain('stroke="url(#hatch-degraded)"');
});

test("a platform is a square and a provider a circle, on either side of the wires", () => {
  const corners = (path: string) =>
    [...drawn("orbit", path).matchAll(/height="40" rx="(\d+)"/g)].map(([, corner]) => corner);
  expect(corners("/cohere")).toEqual(["20", "12"]);
  expect(corners("/platforms/workos")).toEqual(["12", "20", "20"]);
});

test("a product's line says how it does, and below what it is and depends on", () => {
  const words = wordsOf(drawn("orbit", "/providers", "cascade"));
  for (const line of [
    "API At risk Operational Developer platform · Depends on Azure, AWS, Google Cloud, Oracle Cloud and Cloudflare",
    "DeepSeek Chat Operational Consumer app · Own infrastructure",
  ]) {
    expect(words).toContain(line);
  }
});

test("the words of a provider's page start right beside the live dot", () => {
  expect(drawn("orbit", "/openai")).toContain('<p class="kicker">Provider · last poll <span');
});
