import { describe, expect, test } from "vitest";
import { DAILY_BUDGET } from "../../src/domain/sends.ts";
import { DEFAULTS, DIGEST_HOURS, LIMIT_RANGE } from "../../src/domain/settings.ts";
import { LOOKS } from "../../src/looks/looks.ts";
import { consolePage, type ConsoleData } from "../../src/pages/console.ts";

const ZONE = "America/New_York";
const CHANGED = new Date("2026-12-26T01:40:00Z");
const ORBIT: ConsoleData = {
  settings: { ...DEFAULTS, look: "orbit" },
  lookChange: { at: CHANGED.toISOString(), old: "chart", new: "orbit" },
  publicLook: "orbit",
  spent: 4.2,
  testAlarm: null,
  sent: { alarm: 1, contact: 3, "test alarm": 2, other: 1 },
  contactBudget: 9,
  pingedAt: null,
  submissions: { list: [], more: false },
  requests: [],
  diagnostics: {
    sources: [],
    alarms: [],
    summaries: [],
    fallbacks: [],
    logs: [],
    realRequests: [],
  },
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

  test.each(["chart", null])("waits for its confirmation while visitors get %j", (publicLook) => {
    expect(seenAfter(0, { ...ORBIT, publicLook }).look.confirmation).toBe("");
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

describe("the spending", () => {
  const spending = (spent: number | null, limit: number | null) => {
    const settings = { ...DEFAULTS, "monthly-limit": limit };
    return seenAfter(0, { ...ORBIT, settings, spent }).spending;
  };

  test("is what the month has cost, and the limit with its range", () => {
    expect(spending(4.2, 25)).toEqual({ spent: "$4.20", limit: 25, range: LIMIT_RANGE });
  });

  test("has no figure while nobody can tell it, and no limit while none is set", () => {
    expect(spending(null, null)).toMatchObject({ spent: "No data", limit: null });
  });
});

test("each switch shows its setting, and the one for real requests is locked without a limit", () => {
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
  const [, open] = switches({ "monthly-limit": 25, "real-requests": true });
  expect(open).toMatchObject({ id: "real-requests", on: true, locked: false });
});

describe("the emails", () => {
  const emails = (data: Partial<ConsoleData> = {}) => seenAfter(60, { ...ORBIT, ...data }).email;

  test("of the day stand by class with each budget, and test alarms count with contact", () => {
    const { sent, limit, line, classes } = emails();
    expect([sent, limit, line]).toEqual([7, 100, "7 of 100 sent today"]);
    expect(classes).toEqual([
      { name: "Alarm digest", sent: 1, budget: 1 },
      { name: "Contact", sent: 5, budget: 9 },
      { name: "Catalog", sent: 0, budget: 3 },
      { name: "Log scan", sent: 0, budget: 1 },
    ]);
    // Contact stands in the place of the test alarms.
    expect(classes).toHaveLength(Object.keys(DAILY_BUDGET).length);
  });

  test.each([
    [null, "No data"],
    [0, 0],
  ])("show a contact budget of %s as %s", (contactBudget, shown) => {
    expect(emails({ contactBudget }).classes[1]?.budget).toBe(shown);
  });

  test("have a digest at one of the hours on offer", () => {
    const { digestHours } = emails({ settings: { ...DEFAULTS, "digest-hour": 13 } });
    expect(digestHours.map(({ hour }) => hour)).toEqual(DIGEST_HOURS);
    expect(digestHours.filter(({ on }) => on)).toEqual([
      { hour: 13, name: "1:00 PM Eastern", on: true },
    ]);
    expect(digestHours[0]?.name).toBe("12:00 AM Eastern");
  });

  test("name the time of the last ping and of the last test alarm, with the day when it's over", () => {
    const at = CHANGED.toISOString();
    const lines = (seconds: number) => {
      const data = { ...ORBIT, pingedAt: at, testAlarm: { at, outcome: "Sent." } };
      const { lastPing, testAlarm } = seenAfter(seconds, data).email;
      return [lastPing, testAlarm];
    };
    expect(lines(60)).toEqual([
      "Dead-man’s switch: last ping at 8:40 PM.",
      "Test alarm at 8:40 PM: Sent.",
    ]);
    expect(lines(5 * 3_600)).toEqual([
      "Dead-man’s switch: last ping Dec 25 at 8:40 PM.",
      "Test alarm Dec 25 at 8:40 PM: Sent.",
    ]);
    const { lastPing, testAlarm } = emails();
    expect([lastPing, testAlarm]).toEqual(["", ""]);
  });
});

describe("the submissions", () => {
  const submission = (id: string) => ({
    ...{ id, receivedAt: CHANGED.toISOString(), standIn: "Dave", stage: "Stored" },
    message: null,
  });
  const shown = (submissions: ConsoleData["submissions"]) =>
    seenAfter(0, { ...ORBIT, submissions }).submissions;

  test("come in the order of the storage, and the last one leads to the older ones", () => {
    const list = [submission("b"), submission("a")];
    const { items, note, older } = shown({ list, more: true });
    expect(items.map(({ id }) => id)).toEqual(["b", "a"]);
    expect([note, older]).toEqual(["", "/?before=a#submissions"]);
    expect(shown({ list, more: false }).older).toBeNull();
  });

  test("have a line when there are none, and another one when nobody can read them", () => {
    expect(shown({ list: [], more: false }).note).toBe("No submissions.");
    expect(shown(null).note).toBe("No data");
  });

  test("have a table of the requests without a message below the newest page, once there are some", () => {
    const entry = { subject: "Dave", detail: "Stored, one request" };
    const requestsOf = (data: Partial<ConsoleData>, isOlder?: boolean) =>
      consolePage({ ...ORBIT, ...data }, { now: CHANGED, zone: ZONE }, isOlder).submissions
        .requests;
    const requests = [{ ...entry, at: CHANGED.toISOString() }];
    const table = {
      columns: ["Requests without a message", "Time"],
      rows: [{ ...entry, when: "Dec 25, 8:40 PM" }],
    };
    expect(requestsOf({ requests })).toEqual(table);
    expect(requestsOf({ requests, submissions: null })).toEqual(table);
    expect([requestsOf({}), requestsOf({ requests }, true)]).toEqual([null, null]);
  });
});

describe("the diagnostics", () => {
  const { diagnostics: NOTHING } = ORBIT;
  const shown = (diagnostics: Partial<ConsoleData["diagnostics"]>) =>
    seenAfter(0, { ...ORBIT, diagnostics: { ...NOTHING, ...diagnostics } }).diagnostics;

  test("have a table for each kind of entry, with the time or the lack of one", () => {
    const at = CHANGED.toISOString();
    const { note, tables } = shown({
      sources: [{ subject: "https://a.example.com", detail: "Refused: HTTP 503", at: null }],
      fallbacks: [{ subject: "Chart", detail: "", at }],
      logs: [{ subject: "HTTP 500", detail: "error in ai-frontier-status, one time", at }],
      realRequests: [{ subject: "OpenAI, gpt-6-luna", detail: "640 ms, 52 tokens", at }],
    });
    expect(note).toBe("");
    expect(tables).toEqual([
      {
        columns: ["Failed source", "Last reading"],
        rows: [{ subject: "https://a.example.com", detail: "Refused: HTTP 503", when: "No data" }],
      },
      {
        columns: ["Look fallback", "Time"],
        rows: [{ subject: "Chart", detail: "", when: "Dec 25, 8:40 PM" }],
      },
      {
        columns: ["Log entry", "Time"],
        rows: [
          {
            subject: "HTTP 500",
            detail: "error in ai-frontier-status, one time",
            when: "Dec 25, 8:40 PM",
          },
        ],
      },
      {
        columns: ["Last real request", "Time"],
        rows: [
          { subject: "OpenAI, gpt-6-luna", detail: "640 ms, 52 tokens", when: "Dec 25, 8:40 PM" },
        ],
      },
    ]);
  });

  test("have a line when nothing is wrong", () => {
    expect(shown({})).toEqual({ note: "No entries.", tables: [] });
  });
});
