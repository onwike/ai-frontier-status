import { describe, expect, test } from "vitest";
import { DEFAULTS } from "../../src/domain/settings.ts";
import { LOOKS } from "../../src/looks/looks.ts";
import { consolePage, type ConsoleData } from "../../src/pages/console.ts";

const ZONE = "America/New_York";
const CHANGED = new Date("2026-12-26T01:40:00Z");
const ORBIT: ConsoleData = {
  settings: { ...DEFAULTS, look: "orbit" },
  lookChange: { at: CHANGED.toISOString(), old: "chart", new: "orbit" },
};
const seenAfter = (seconds: number, data = ORBIT) =>
  consolePage(data, { now: new Date(CHANGED.getTime() + seconds * 1000), zone: ZONE });

test("the console has a title and the zone of its reader", () => {
  const { title, zone } = seenAfter(0);
  expect([title, zone]).toEqual(["AI Frontier Status: Operations console", ZONE]);
});

describe("the look", () => {
  test("can be any that the site has, and one of them is on", () => {
    const { choices } = seenAfter(0).look;
    expect(choices.map(({ id }) => id)).toEqual(Object.keys(LOOKS));
    expect(choices).toEqual([
      { id: "chart", name: "Chart", on: false },
      { id: "orbit", name: "Orbit", on: true },
    ]);
  });

  test("is confirmed until every visitor sees it", () => {
    const line = "Orbit is on, and visitors will see it in about two minutes.";
    expect([0, 119, 120].map((seconds) => seenAfter(seconds).look.confirmation)).toEqual([
      line,
      line,
      "",
    ]);
  });

  test("keeps its last change, in the reader's time", () => {
    const line = "Last changed Dec 25 at 8:40 PM, from Chart to Orbit.";
    expect(seenAfter(0).look.lastChange).toBe(line);
    expect(seenAfter(86_400).look.lastChange).toBe(line);
  });

  test("has neither line before its first change", () => {
    const { confirmation, lastChange } = seenAfter(0, { ...ORBIT, lookChange: null }).look;
    expect([confirmation, lastChange]).toEqual(["", ""]);
  });
});

test("each switch shows its setting, and the one for real requests is locked", () => {
  const switches = (settings: Partial<ConsoleData["settings"]>) =>
    seenAfter(0, { ...ORBIT, settings: { ...DEFAULTS, ...settings } }).switches.map(
      ({ id, name, on, locked }) => ({ id, name, on, locked }),
    );
  expect(switches({})).toEqual([
    { id: "summaries", name: "AI summaries", on: true, locked: false },
    { id: "real-requests", name: "Real-request probes", on: false, locked: true },
    { id: "alarm-emails", name: "Alarm emails", on: true, locked: false },
  ]);
  const ons = switches({ summaries: false, "alarm-emails": false }).map(({ on }) => on);
  expect(ons).toEqual([false, false, false]);
});
