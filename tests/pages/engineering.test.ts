import { describe, expect, test } from "vitest";
import type { Accuracy, Records } from "../../src/pages/engineering-data.ts";
import { engineeringPage, type Line } from "../../src/pages/engineering.ts";
import type { SpendingData } from "../../src/pages/spending-data.ts";
import { dateAndTimeOf } from "../../src/pages/time.ts";
import { SEED_CATALOG } from "../../src/seed-catalog.ts";
import { build, noRecords, olderBuild, records, spending } from "./records.ts";
import { at, READER } from "./sample.ts";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const page = (data: Partial<Records> = records(), reader = READER) =>
  engineeringPage(data, SEED_CATALOG, reader);
/** A line as the reader sees it, with its figures in brackets. */
const written = (line: Line) =>
  line.map((part) => (typeof part === "string" ? part : `[${part.text}]`)).join("");
const partsOf = (shown = page()) => shown.stages.flatMap(({ parts }) => parts);
const runOf = (name: string, shown = page()) => partsOf(shown).find(({ id }) => id === name)?.run;

test("the page starts with four figures, each with the record it comes from", () => {
  const source = "/engineering/reliability.json";
  expect(page().stats).toEqual([
    {
      name: "polls on time, 30 days",
      value: { text: "99.6%", source },
      state: "Operational",
    },
    { name: "polls run", value: { text: "8,638", source }, state: null },
    { name: "typical poll", value: { text: "1.8 s", source }, state: null },
    { name: "missed polls", value: { text: "2", source }, state: "Down" },
  ]);
});

test("the figures stand out only while the target is met or a poll is missed", () => {
  const { reliability, ...others } = records();
  const statesAt = (onTimePercent: number) => {
    const polls = { ...reliability.polls, onTimePercent, missed: 0 };
    const { stats } = page({ ...others, reliability: { ...reliability, polls } });
    return stats.map(({ state }) => state);
  };
  expect(statesAt(99.4)).toEqual([null, null, null, null]);
  expect(statesAt(99.5)).toEqual(["Operational", null, null, null]);
});

describe("the reliability of the polls", () => {
  const reliability = (data = records()) => {
    const part = page(data).reliability;
    if (part === null) throw new Error("The part is missing.");
    return part;
  };

  test("stands against its target and its budget", () => {
    const { target, budget, policy, freshness, readings } = reliability();
    expect(written(target)).toBe("Target: [99.5%] of polls on time");
    expect(budget).toMatchObject({ share: 28 / 43, state: "Degraded" });
    expect(budget && written(budget.line)).toBe("[28 of 43] used, counting missed polls");
    expect(written(policy)).toBe(
      "A [99.5%] target allows [43 late polls] a month. Past that limit, feature work stops until reliability recovers.",
    );
    expect(freshness).toMatchObject({ share: 0.9994, state: "Operational" });
    expect(freshness && written(freshness.line)).toBe(
      "[99.94%] of minutes with every source under 15 minutes old",
    );
    expect(readings).toMatchObject({ share: 0.9995, state: "Operational" });
    expect(readings && written(readings.line)).toBe("[99.95%] of expected readings arrived");
  });

  test("an older entry without the readings and the sources keeps all the others", () => {
    const { reliability: known, ...others } = records();
    delete known.readings;
    delete known.sources;
    expect(reliability({ ...others, reliability: known })).toEqual({
      ...reliability(),
      readings: null,
      sources: [],
    });
  });

  test("the bar of the budget is empty at first and full once the budget is spent", () => {
    const { reliability: known, ...others } = records();
    const budgetOf = (allowed: number, used: number) => {
      const errorBudget = { ...known.errorBudget, allowed, used, spent: used > allowed };
      return reliability({ ...others, reliability: { ...known, errorBudget } }).budget;
    };
    expect(budgetOf(1, 0)).toMatchObject({ share: 0, state: "Degraded" });
    expect(budgetOf(43, 43)).toMatchObject({ share: 1, state: "Degraded" });
    expect(budgetOf(43, 50)).toMatchObject({ share: 1, state: "Down" });
    expect(budgetOf(0, 1)).toBeNull();
  });

  test("each status page stands there under the name of its owner", () => {
    const read = Object.values(SEED_CATALOG.pages).filter(({ feeds }) => feeds.length > 0);
    const pages = records().reliability.sources?.map(({ page }) => page);
    expect(new Set(pages)).toEqual(new Set(read.map(({ url }) => url)));
    const owners = [...SEED_CATALOG.providers, ...SEED_CATALOG.platforms].map(({ name }) => name);
    const names = reliability().sources.map(({ name }) => name);
    expect(names.filter((name) => !owners.includes(name))).toEqual([]);
    expect(new Set(names).size).toBe(pages?.length);
  });

  test("a source has its last reading, if there is one, and its longest gap", () => {
    const source = "/engineering/reliability.json";
    const [first] = reliability().sources;
    expect(first).toEqual({
      name: "Google Cloud",
      lastRead: "12:35 PM",
      longestGap: { text: "56 min", source },
    });
    const { reliability: known, ...others } = records();
    const never = {
      page: "https://status.x.ai/",
      lastReadAt: null,
      unreadSince: at(10, 10).toISOString(),
      longestGapMinutes: 200,
    };
    const dayBefore = { ...never, lastReadAt: at(-14).toISOString() };
    const sources = [never, dayBefore];
    expect(reliability({ ...others, reliability: { ...known, sources } }).sources).toMatchObject([
      { name: "SpaceXSI", lastRead: "No data", longestGap: { text: "3 h 20 min", source } },
      { lastRead: "Dec 16, 10:00 AM" },
    ]);
  });

  test("each job has its processor time, next to the budget of all", () => {
    const source = "/engineering/processor.json";
    const { processor } = reliability();
    expect(processor && written(processor.budget)).toBe("Budget: [1,000 ms]");
    expect(processor?.jobs[0]).toEqual({ name: "Poller", time: { text: "325 ms", source } });
    expect(processor?.jobs.map(({ name }) => name)).toEqual([
      ...["Poller", "Probes", "Spending", "Real-request probes"],
      ...["Watchdog", "Clean-up", "Log scan", "Processor time"],
    ]);
    expect(reliability(noRecords()).processor).toBeNull();
  });

  test("a board without a poll or an alarm has no data on alarms", () => {
    const { reliability: known, ...others } = noRecords();
    const { alarms } = records().reliability;
    expect(reliability(noRecords()).alarms).toBeNull();
    const recorded = { ...others, reliability: { ...known, alarms } };
    expect(reliability(recorded).alarms?.shown).toHaveLength(2);
    const calm = { ...records().reliability, alarms: [] };
    expect(reliability({ ...others, reliability: calm }).alarms).toEqual({ shown: [], rest: [] });
  });

  test("the newest three alarms and all that are open stand in view", () => {
    const { reliability: known, ...others } = records();
    const alarmsAfter = (open: number) => {
      const alarms = Array.from({ length: 6 }, (_, index) => ({
        kind: "overdue job",
        subject: "probes",
        raisedAt: at(12, -index).toISOString(),
        clearedAt: index < open ? null : at(12, 1 - index).toISOString(),
      }));
      const { shown, rest } =
        reliability({ ...others, reliability: { ...known, alarms } }).alarms ?? {};
      return [shown, rest].map((part) => part?.map(({ raised }) => raised.text));
    };
    const [first, second, third, fourth, ...oldest] = [0, 1, 2, 3, 4, 5].map((minutes) =>
      dateAndTimeOf(at(12, -minutes), READER),
    );
    const newest = [first, second, third];
    expect(alarmsAfter(0)).toEqual([newest, [fourth, ...oldest]]);
    expect(alarmsAfter(2)).toEqual([newest, [fourth, ...oldest]]);
    expect(alarmsAfter(4)).toEqual([[...newest, fourth], oldest]);
  });
});

describe("the timing of the polls", () => {
  const timing = (data = records(), zone = READER.zone, now = READER.now) => {
    const found = page(data, { now, zone }).reliability?.timing;
    if (!found) throw new Error("The timing is missing.");
    return found;
  };

  test("has a cell for each hour of the 30 days, on the reader's own days", () => {
    const { days, dates, cells, summary } = timing();
    expect(days).toBe(31);
    expect(dates).toEqual(["Nov 17", "Dec 2", "Dec 17"]);
    expect(cells.onTime).toHaveLength(709);
    expect(cells.onTime[0]).toEqual({ day: 0, hour: 13 });
    expect(cells.late).toHaveLength(11);
    expect(cells.late[0]).toEqual({ day: 4, hour: 2 });
    expect(cells.late.at(-1)).toEqual({ day: 30, hour: 13 });
    expect(cells.missed).toEqual([{ day: 17, hour: 4 }]);
    expect(summary).toBe("Poll timing by hour, last 30 days: 26 late, 2 missed, the rest on time.");
  });

  test("follows the reader's clock", () => {
    const tokyo = timing(records(), "Asia/Tokyo");
    expect(tokyo.dates).toEqual(["Nov 18", "Dec 3", "Dec 18"]);
    expect(tokyo.cells.missed).toEqual([{ day: 16, hour: 18 }]);
    const kolkata = timing(records(), "Asia/Kolkata");
    expect(kolkata.cells.missed).toEqual([{ day: 17, hour: 14 }]);
  });

  test("keeps its 24 hours when the clock goes back", () => {
    const now = new Date("2026-11-10T18:31:20.000Z");
    const { days, cells } = timing(records(now), READER.zone, now);
    expect(days).toBe(31);
    const all = [...cells.onTime, ...cells.late, ...cells.missed];
    expect(all).toHaveLength(721);
    expect(all.filter(({ day, hour }) => day === 21 && hour === 1)).toHaveLength(2);
  });

  test("leaves the time before the first poll empty", () => {
    const { reliability, ...others } = records();
    const window = { ...reliability.window, from: at(12, 10).toISOString() };
    const { days, cells } = timing({
      ...others,
      reliability: { ...reliability, window, hours: [] },
    });
    expect(days).toBe(31);
    expect(cells).toEqual({
      onTime: [
        { day: 30, hour: 12 },
        { day: 30, hour: 13 },
      ],
      late: [],
      missed: [],
    });
  });

  test("shows an hour as missed even when others of its polls were late", () => {
    const { reliability, ...others } = records();
    const hours = [{ from: at(9).toISOString(), late: 3, missed: 1 }];
    const { cells } = timing({ ...others, reliability: { ...reliability, hours } });
    expect([cells.late, cells.missed]).toEqual([[], [{ day: 30, hour: 9 }]]);
  });

  test("lists the hours with trouble", () => {
    expect(timing().rows).toHaveLength(12);
    expect(timing().rows[5]).toEqual({
      time: "Dec 4, 4:00 AM",
      value: { text: "0 late, 2 missed", source: "/engineering/reliability.json" },
    });
  });
});

describe("the gates of a release", () => {
  const source = "/engineering/build.json";

  test("each have what their check found, and the heading counts them", () => {
    const { heading, all } = page({ build: build() }).gates ?? {};
    expect(heading).toEqual(["All release code must clear", "these five gates."]);
    expect(all?.map(({ name, check, result }) => [name, check, result])).toEqual([
      ["Unit", "Unit tests", { text: "1,103 passed", source }],
      ["Workers", "Worker integration tests", { text: "212 passed", source }],
      ["Browser", "Browser tests", { text: "94 passed", source }],
      ["Accessibility", "Accessibility scan", { text: "0 issues", source }],
      ["Lighthouse", "Lighthouse", { text: "97 to 100", source }],
    ]);
  });

  test("have one score when every page has the same", () => {
    const lighthouse = { pages: 16, lowest: 100, highest: 100 };
    const { all } = page({ build: { ...build(), lighthouse } }).gates ?? {};
    expect(all?.at(-1)?.result.text).toBe("100");
  });

  test("stay out without a report of the build", () => {
    expect(page().gates).toBeNull();
  });
});

describe("the coverage of the code", () => {
  const coverage = (report = build()) => page({ build: report }).gates?.coverage ?? [];

  test("stands next to its target", () => {
    expect(
      coverage().map(({ name, target, share }) => [name, written(target), written(share.line)]),
    ).toEqual([
      ["Coverage, trust-critical code", "Target: [95%]", "[99.72%] of lines"],
      ["Coverage, all code", "Target: [75%]", "[97.41%] of lines"],
    ]);
    expect(coverage().map(({ share }) => share.share)).toEqual([0.9972, 0.9741]);
  });

  test.each([
    [95, 75, ["Operational", "Operational"]],
    [94.99, 75, ["Degraded", "Operational"]],
    [95, 74.99, ["Operational", "Degraded"]],
  ])("of %d and %d percent meets or misses its target", (trustCritical, overall, states) => {
    const others = { functions: 100, statements: 100 };
    const report = {
      ...build(),
      coverage: {
        trustCritical: { ...others, lines: trustCritical, target: 95 },
        overall: { ...others, lines: overall, target: 75 },
      },
    };
    expect(coverage(report).map(({ share }) => share.state)).toEqual(states);
  });

  test("goes by the target of its own report", () => {
    const all = { functions: 100, statements: 100, lines: 98.5, target: 99 };
    const [found] = coverage({ ...build(), coverage: { trustCritical: all, overall: all } });
    expect(found && written(found.target)).toBe("Target: [99%]");
    expect(found?.share.state).toBe("Degraded");
  });

  test("stays out while the report has no target", () => {
    expect(coverage(olderBuild())).toEqual([]);
  });
});

describe("the changes of the status rules", () => {
  const rules = (report = build()) => page({ build: report }).gates?.rules;

  test("lead to the commit of the failing test and to the one of the code", () => {
    const [newest] = build().rules ?? [];
    const title =
      "After a missed poll, a state counts as Unknown once its last reading is more than 15 minutes old.";
    expect(rules()?.shown[0]).toEqual({
      title,
      commits: [
        { name: "Failing test", label: `Failing test, ${title}`, href: newest?.tests },
        { name: "Code", label: `Code, ${title}`, href: newest?.code },
      ],
    });
  });

  test("show the six newest at first", () => {
    const { shown = [], rest = [] } = rules() ?? {};
    expect([shown.length, rest.length]).toEqual([6, 8]);
    expect([...shown, ...rest].map(({ title }) => title)).toEqual([
      "After a missed poll, a state counts as Unknown once its last reading is more than 15 minutes old.",
      "Each scheduled poll has one expected reading per source.",
      "An incident at a platform counts as a cascade when a provider that runs on it has an incident at the same time.",
      "Every 30-day figure on this page expires two hours after its last update.",
      "The freshness figure covers every minute of the last 30 days.",
      "Each platform and provider in the headline has its own state.",
      "Several probe results in a row that disagree with the official status count as one disagreement.",
      "A finished poll is on time when it started within 60 seconds of its scheduled time.",
      "A probe result expires after 15 minutes.",
      "Each hour of history has separate totals for normal operation and outages.",
      "Availability is the share of recorded time in normal operation.",
      "An operational product is at risk while a service it depends on is down or has degraded performance.",
      "A probe result is Down after three consecutive failed probes.",
      "Set each state from the official status page",
    ]);
  });

  test("need a line of their own", () => {
    const [newest] = build().rules ?? [];
    const unknown = newest && { ...newest, title: "Add another rule" };
    expect(rules({ ...build(), rules: unknown ? [unknown] : [] })).toEqual({ shown: [], rest: [] });
  });

  test.each([
    ["without them", olderBuild()],
    ["with none", { ...build(), rules: [] }],
  ])("stay out of a report %s", (_, report) => {
    expect(rules(report)).toEqual({ shown: [], rest: [] });
  });
});

describe("how a status reaches the page", () => {
  test("the parts stand in five stages", () => {
    expect(page().stages.map(({ name, parts }) => [name, parts.map((part) => part.name)])).toEqual([
      ["Sources", ["Official status pages", "Probes"]],
      ["Scheduled Workers", ["Poller", "Log scan"]],
      ["Storage", ["D1", "R2", "KV"]],
      ["Out", ["Public Worker", "Admin Worker", "Email"]],
      ["Watchdog", ["Dead-man’s switch"]],
    ]);
    expect(partsOf()[0]?.note).toBe("8 providers, 6 platforms");
    const platforms = SEED_CATALOG.platforms.slice(0, 1);
    const small = engineeringPage(records(), { ...SEED_CATALOG, platforms }, READER);
    expect(partsOf(small)[0]?.note).toBe("8 providers, 1 platform");
  });

  test("each part says when it last succeeded", () => {
    const source = "/engineering/runs.json";
    expect(runOf("poller")).toEqual({
      state: "Operational",
      text: { text: "1:30 PM · succeeded", source },
    });
    expect(runOf("email")).toMatchObject({ text: { text: "8:02 AM · succeeded" } });
    expect(runOf("logs")).toMatchObject({ text: { text: "6:44 AM · succeeded" } });
    expect([runOf("site"), runOf("admin")]).toEqual([null, null]);
  });

  test("a part is overdue past its own limit", () => {
    const later = page(records(), { ...READER, now: new Date(READER.now.getTime() + 20 * MINUTE) });
    expect(runOf("poller", later)).toMatchObject({
      state: "Degraded",
      text: { text: "1:30 PM · overdue" },
    });
    expect(runOf("email", later)).toMatchObject({ state: "Operational" });
    const tomorrow = page(records(), {
      ...READER,
      now: new Date(READER.now.getTime() + 24 * HOUR),
    });
    expect(runOf("email", tomorrow)).toMatchObject({
      state: "Degraded",
      text: { text: "Dec 17, 8:02 AM · overdue" },
    });
  });

  test("the email leads to the contact pipeline once a request shows there", () => {
    const linksOf = (hasPipeline: boolean) =>
      partsOf(engineeringPage(records(), SEED_CATALOG, READER, hasPipeline)).flatMap(
        ({ id, link }) => (link ? [{ id, ...link }] : []),
      );
    expect(linksOf(true)).toEqual([
      { id: "email", href: "/contact#pipeline", name: "Contact pipeline" },
    ]);
    expect(linksOf(false)).toEqual([]);
  });

  test("a part without a run in the record shows none", () => {
    const { runs, ...others } = records();
    delete runs.parts.email;
    const shown = page({ ...others, runs });
    expect(runOf("email", shown)).toBeNull();
    expect(runOf("poller", shown)).not.toBeNull();
  });
});

test("the accuracy of the probes and the cascades", () => {
  const source = "/engineering/accuracy.json";
  expect(page().accuracy).toMatchObject({
    stats: [
      {
        name: "Probe agreement with official status",
        value: { text: "99.96%", source },
        state: null,
      },
      { name: "Cascades flagged", value: { text: "3", source }, state: null },
      { name: "Cascades the platform confirmed", value: { text: "1", source }, state: null },
      { name: "Probe disagreements raised", value: { text: "3", source }, state: null },
    ],
    cascades: [
      [{ text: "Dec 17, 1:10 PM", source }, "Cloudflare", "OpenAI, SpaceXSI and Perplexity", "Yes"],
      [{ text: "Dec 9, 9:40 AM", source }, "AWS", "Anthropic", "No data"],
      [{ text: "Nov 28, 8:25 PM", source }, "Google Cloud", "Google Gemini and Cohere", "No"],
    ],
  });
});

test("the cascades are missing before the first poll, and empty in a calm month", () => {
  const cascadesOf = (accuracy: Accuracy) =>
    page({ ...records(), accuracy }).accuracy?.cascades?.length;
  const { accuracy } = records();
  const { accuracy: never } = noRecords();
  const { unknown, ...older } = never;
  expect(unknown?.states).toBe(0);
  const quiet = { ...accuracy, cascades: never.cascades };
  expect([never, quiet, older].map(cascadesOf)).toEqual([undefined, 0, 0]);
  expect(cascadesOf({ ...never, cascades: accuracy.cascades })).toBe(3);
});

test("how often the board said Unknown, and why", () => {
  const source = "/engineering/accuracy.json";
  const figure = (text: string) => ({ text, source });
  expect(page().accuracy?.unknown).toEqual({
    share: ["", figure("5.31%"), " of all states"],
    causes: [
      ["No feed", figure("8,572"), figure("5.26%")],
      ["Timeout", figure("53"), figure("0.03%")],
      ["Missed poll", figure("36"), figure("0.02%")],
    ],
  });
  const { accuracy, ...others } = records();
  const { unknown, ...older } = accuracy;
  expect(unknown).toBeDefined();
  expect(page({ ...others, accuracy: older }).accuracy?.unknown).toBeNull();
  expect(page(noRecords()).accuracy?.unknown).toBeNull();
  const never = { states: 100, unknown: 0, percent: 0, causes: [] };
  expect(page({ ...others, accuracy: { ...accuracy, unknown: never } }).accuracy?.unknown).toEqual({
    share: ["", figure("0.00%"), " of all states"],
    causes: [],
  });
});

describe("the cost", () => {
  const source = "/engineering/spending.json";
  const valuesOf = (data: Partial<Records>) => page(data).cost.map(({ value }) => value);

  test("is what the month has cost, and the tokens of the day", () => {
    expect(page({ spending: { ...spending(), estimatedDollars: 0 } }).cost).toEqual([
      { name: "Spent this month", value: { text: "$4.27", source }, state: null },
      { name: "AI tokens used today.", value: { text: "48,210", source }, state: null },
    ]);
  });

  test("goes by the word estimate while no bill names a part of it", () => {
    const nameOf = (record: Partial<SpendingData>) =>
      page({ spending: { ...spending(), ...record } }).cost[0]?.name;
    expect(nameOf({ estimatedDollars: 0.001 })).toBe("Spent this month · Estimate");
    expect(nameOf({ estimatedDollars: 0.01, spentDollars: null })).toBe("Spent this month");
  });

  test.each([
    [0, "$0.00"],
    [0.5, "$0.50"],
    [1234, "$1,234.00"],
  ])("has two decimals: %d dollars", (spentDollars, text) => {
    expect(valuesOf({ spending: { ...spending(), spentDollars } })[0]).toEqual({ text, source });
  });

  test("has no figure while nobody can tell it or the record is missing", () => {
    expect(valuesOf({ spending: { ...spending(), spentDollars: null } })).toEqual([
      "No data",
      { text: "48,210", source },
    ]);
    expect(valuesOf({})).toEqual(["No data", "No data"]);
  });

  test.each([
    ["2026-12-30T23:59:59.999Z", ["$4.27", "48,210"]],
    ["2026-12-31T00:00:00.000Z", ["$4.27", "No data"]],
    ["2026-12-31T23:59:59.999Z", ["$4.27", "No data"]],
    ["2027-01-01T00:00:00.000Z", ["No data", "No data"]],
    ["2027-12-30T23:58:00.000Z", ["No data", "No data"]],
  ])("comes from a record of the same month and day (UTC): %s", (time, texts) => {
    const record = spending(new Date("2026-12-30T23:58:00Z"));
    const { cost } = page({ spending: record }, { ...READER, now: new Date(time) });
    expect(cost.map(({ value }) => (typeof value === "string" ? value : value.text))).toEqual(
      texts,
    );
  });
});

test("the one rule with a number leads to its record", () => {
  expect(page().rules.map(({ text }) => written(text))).toEqual([
    "Probes confirm the official status.",
    "Any reading older than [15 minutes] shows as Unknown.",
    "Every state on the board comes from an official status page.",
    "When a status page doesn’t list a product, the board shows Not listed with the product’s probe results beside it.",
  ]);
});

test("the figures of 30 days stay out once they're older than two hours", () => {
  const { computedAt } = records().reliability;
  const after = (hours: number) =>
    page(records(), { ...READER, now: new Date(Date.parse(computedAt) + hours * HOUR + 1) });
  expect(after(1.9)).toMatchObject({ stats: { length: 4 }, reliability: {}, accuracy: {} });
  const { stats, reliability, accuracy } = after(2);
  expect([stats, reliability, accuracy]).toEqual([[], null, null]);
  expect(runOf("poller", after(2))).toMatchObject({ text: { text: "1:30 PM · overdue" } });
});

describe("a new board", () => {
  test("has no figures before its first poll is over", () => {
    const { stats, reliability, accuracy } = page(noRecords());
    expect(stats.map(({ value }) => (typeof value === "string" ? value : value.text))).toEqual([
      "No data",
      "0",
      "No data",
      "0",
    ]);
    expect(reliability).toMatchObject({ timing: null, budget: null, freshness: null });
    expect(accuracy?.stats[0]?.value).toBe("No data");
    expect(runOf("poller", page(noRecords()))).toEqual({ state: null, text: "No data" });
  });

  test("leaves out what has no record at all", () => {
    const { stats, reliability, accuracy, stages, rules } = page({});
    expect([stats, reliability, accuracy]).toEqual([[], null, null]);
    expect(stages.flatMap(({ parts }) => parts).every(({ run }) => run === null)).toBe(true);
    expect(rules[1] && written(rules[1].text)).toBe(
      "Any reading older than 15 minutes shows as Unknown.",
    );
  });
});
