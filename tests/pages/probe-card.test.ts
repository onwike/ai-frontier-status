import { expect, test } from "vitest";
import type { PageData } from "../../src/pages/data.ts";
import { probeCard, probeLine } from "../../src/pages/probe-card.ts";
import { READER, sample } from "./sample.ts";

const API = "openai/api";
/** Checks of 300 ms, apart from the given ones. A slot is five minutes, and the last one is 1:30 PM. */
function answering(others: Record<number, number | null>): PageData {
  const data = sample();
  const responses = data.slots.states[API]?.split("").map((_, slot, all) => {
    const back = all.length - 1 - slot;
    const other = others[back];
    return other === undefined ? 300 : other;
  });
  return { ...data, slots: { ...data.slots, responses: { [API]: responses ?? [] } } };
}
const card = (data: PageData) => probeCard(data, API, "Reachability", READER);

test("the card gives the figures of the last 24 hours and the answered share of 30 days", () => {
  expect(card(answering({ 40: 610 })).figures).toEqual([
    { value: "300 ms", name: "Nominal response" },
    { value: "610 ms", name: "slowest check" },
    { value: "288", name: "checks a day" },
    { value: "99.97%", name: "Probe checks answered over 30 days" },
  ]);
});

test("the chart has a point for each quarter of an hour, and names a slow check", () => {
  // The checks of 1:15, 1:20 and 1:25 PM
  const { chart } = card(answering({ 1: 310, 2: 610, 3: 305 }));
  expect(chart?.points).toHaveLength(96);
  expect(chart?.points.slice(-2)).toEqual([
    {
      time: "1:15 PM to 1:30 PM",
      value: "310 ms, with a slow check at 610 ms",
      median: 310,
      slow: 610,
    },
    { time: "1:30 PM to 1:31 PM", value: "300 ms", median: 300, slow: null },
  ]);
  expect(chart).toMatchObject({
    top: 700,
    axis: ["700 ms", "350 ms", "0 ms"],
    ticks: ["2:00 PM", "8:00 PM", "2:00 AM", "8:00 AM", "1:31 PM"],
  });
});

test.each([
  ["no slow checks", {}],
  ["one slow check at 610 ms", { 9: 610 }],
  ["three slow checks, slowest 903 ms", { 9: 610, 30: 903, 31: 501 }],
])("the chart's name says %s", (text, others) => {
  expect(card(answering(others)).chart?.label).toBe(
    `Probe response time, last 24 hours: nominal 300 ms, ${text}`,
  );
});

test("the chart grows with the slowest check, and leaves out what got no response", () => {
  const { chart } = card(answering({ 0: null, 9: 903 }));
  expect(chart?.top).toBe(1000);
  expect(chart?.points.at(-1)).toMatchObject({ value: "No data", median: null });
});

test("a limited endpoint has no response times, and one without checks has no data", () => {
  const limited = probeCard(sample(), API, "Restricted", READER);
  expect(limited.chart).toBeNull();
  expect(limited.figures.map(({ name }) => name)).toEqual([
    "checks a day",
    "Probe checks answered over 30 days",
  ]);
  const none = { ...answering({}), probes: {} };
  expect(card(none).figures.at(-1)?.value).toBe("No data");
});

test.each([
  ["Reachability", "Probe: reachable, 300 ms nominal"],
  ["Authenticated", "Probe: authenticated, 300 ms nominal"],
  ["Restricted", "Probe: restricted"],
  ["Down", "Probe: down"],
  [null, ""],
] as const)("the line for %s is %s", (result, line) => {
  expect(probeLine(sample(), API, result, READER)).toBe(line);
});
