import { expect, test } from "vitest";
import { hatchOf, linePath, stateClass, stateLine, strip } from "../../src/looks/marks.ts";
import { compact } from "./markup.ts";

test("every state has a sign beside its colour", () => {
  const states = ["Operational", "Degraded", "Down", "Unknown", "Not listed"] as const;
  expect(states.map(stateClass)).toEqual(["operational", "degraded", "down", "unknown", "unknown"]);
  const signs = states.map((state) => / d="([^"]+)"/.exec(stateLine(state).text)?.[1]);
  expect(new Set(signs).size).toBe(4);
  expect(compact(stateLine("Down", "Down since 1:05 PM").text)).toMatch(
    /<\/svg>Down since 1:05 PM<\/span>$/,
  );
});

test("trouble keeps its pattern where the colours are gone", () => {
  expect([hatchOf("Degraded"), hatchOf("Down")]).toEqual([
    "url(#hatch-degraded)",
    "url(#hatch-down)",
  ]);
  expect([hatchOf("Operational"), hatchOf("Unknown"), hatchOf(null)]).toEqual([null, null, null]);
});

test("a strip joins neighbours in the same state, and is only a line without a reading", () => {
  const text = compact(strip(["Operational", "Operational", "Down", null], "The day").text);
  expect(text).toContain('role="img" aria-label="The day" viewBox="0 0 4 10"');
  expect(text.match(/<rect class="[^>]+/g)).toEqual([
    '<rect class="operational" x="0" y="0" width="2" height="10"/',
    '<rect class="down" x="2" y="0" width="1" height="10"/',
    '<rect class="unknown" x="3" y="4" width="1" height="2"/',
  ]);
  expect(text).toContain('<rect x="2" y="0" width="1" height="10" fill="url(#hatch-down)"/>');
});

test("a line breaks where a value is missing", () => {
  const path = linePath(
    [1, 2, null, 3, null],
    (index) => index * 10,
    (value) => value / 3,
  );
  expect(path).toBe("M0 0.3h0L10 0.7M30 1h0");
  expect(linePath([null], Number, Number)).toBe("");
});
