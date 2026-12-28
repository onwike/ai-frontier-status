import { afterAll, afterEach, beforeAll, describe, expect, test, vi } from "vitest";
import { MONTHLY_GUARD } from "../../src/collector/sends.ts";
import { finishJob } from "../../src/collector/jobs.ts";
import { sendTestAlarm } from "../../src/collector/test-alarm.ts";
import { DB, rows } from "../collector/database.ts";
import { wordsOf } from "../looks/markup.ts";
import { makeKey, NOW, OWNER, publishKeys, tokenOf } from "./access.ts";
import { listen } from "./log.ts";
import { ENV, send, visit } from "./visit.ts";

let token: string;
beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOW * 1000 });
  const key = await makeKey("email");
  await publishKeys(key);
  token = await tokenOf(key);
});
afterEach(() => vi.restoreAllMocks());
afterAll(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const read = async () => wordsOf(await (await visit(token)).text());
const audit = () => rows("SELECT at, who, name, old, new FROM audit ORDER BY id");
const AT = "2026-12-17T18:31:00.000Z";

describe("a test alarm", () => {
  /** A collector whose mail goes to a mail service with the given answer. */
  function collector(status: number) {
    const sent: string[] = [];
    const signals: (AbortSignal | null | undefined)[] = [];
    const fetch = (_url: string, init: RequestInit) => {
      sent.push(init.body as string);
      signals.push(init.signal);
      return Promise.resolve(new Response("{}", { status }));
    };
    const mail = { fetch, apiKey: "test-key", recipient: OWNER };
    const COLLECTOR = { sendTestAlarm: () => sendTestAlarm(DB, mail, new Date()) };
    return { sent, signals, COLLECTOR };
  }

  test("arrives with the prefix of the alarms, and the console and the audit have it", async () => {
    const { sent, COLLECTOR } = collector(200);
    const response = await send(token, "/test-alarm", {}, {}, { ...ENV, COLLECTOR });
    expect([response.status, response.headers.get("Location")]).toEqual([303, "/#test-alarm"]);
    expect(sent.map((body) => (JSON.parse(body) as { subject: string }).subject)).toEqual([
      "AI Frontier Status Alarm: test, 2026-12-17",
    ]);
    expect(await audit()).toEqual([
      { at: AT, who: OWNER, name: "test-alarm", old: "null", new: '"Sent."' },
    ]);
    const words = await read();
    expect(words).toContain("Test alarm at 6:31 PM: Sent.");
    expect(words).toContain("1 of 100 sent today");
  });

  test("that fails says why, until the next one", async () => {
    await send(token, "/test-alarm", {}, {}, { ...ENV, ...collector(401) });
    expect(await read()).toContain("Test alarm at 6:31 PM: The mail service answered HTTP 401.");
    await send(token, "/test-alarm", {}, {}, { ...ENV, ...collector(200) });
    expect(await read()).toContain("Test alarm at 6:31 PM: Sent.");
  });

  test("that finds the month's budget spent says so", async () => {
    await rows(`INSERT INTO sends VALUES ('2026-12-01', 'catalog', ${String(MONTHLY_GUARD)})`);
    const { sent, COLLECTOR } = collector(200);
    await send(token, "/test-alarm", {}, {}, { ...ENV, COLLECTOR });
    expect(await read()).toContain("Test alarm at 6:31 PM: The budget for emails is spent.");
    expect(sent).toEqual([]);
  });

  test("that fails in any other way leaves the reason to the log", async () => {
    const log = listen();
    const reason = "The operation was aborted due to timeout";
    const COLLECTOR = { sendTestAlarm: () => Promise.reject(new Error(reason)) };
    await send(token, "/test-alarm", {}, {}, { ...ENV, COLLECTOR });
    expect(await read()).toContain("Test alarm at 6:31 PM: Failed.");
    expect(await rows("SELECT new FROM audit")).toEqual([{ new: '"Failed."' }]);
    expect(log).toEqual([expect.stringContaining(reason)]);
  });

  test("leaves the log quiet when the mail service answers", async () => {
    const log = listen();
    for (const status of [200, 401, 500]) {
      await send(token, "/test-alarm", {}, {}, { ...ENV, ...collector(status) });
    }
    expect(log).toEqual([]);
  });

  test("gives the mail service ten seconds", async () => {
    const limit = vi.spyOn(AbortSignal, "timeout");
    const { signals, COLLECTOR } = collector(200);
    await send(token, "/test-alarm", {}, {}, { ...ENV, COLLECTOR });
    expect(limit).toHaveBeenCalledExactlyOnceWith(10_000);
    expect(signals).toEqual([limit.mock.results[0]?.value]);
  });

  test("goes out only for somebody with a valid token", async () => {
    const { sent, COLLECTOR } = collector(200);
    const response = await send(null, "/test-alarm", {}, {}, { ...ENV, COLLECTOR });
    expect(response.status).toBe(403);
    expect(sent).toEqual([]);
    expect(await audit()).toEqual([]);
  });
});

test("the console counts the emails of the mail service's day, and takes the budget of contact from the database", async () => {
  await rows(
    `INSERT INTO sends VALUES ('2026-12-16', 'catalog', 3), ('2026-12-17', 'alarm', 1),
     ('2026-12-17', 'contact', 2), ('2026-12-17', 'test alarm', 1), ('2026-12-17', 'other', 1)`,
  );
  const words = await read();
  expect(words).toContain("5 of 100 sent today");
  expect(words).toContain("Alarm digest 1 1 Contact 3 No data Catalog 0 3 Log scan 0 1");
  await rows("INSERT INTO email_budgets VALUES ('another', 4), ('contact', 9)");
  expect(await read()).toContain("Contact 3 9 Catalog");
});

test("the console says when the outside check last had a ping", async () => {
  await finishJob(DB, "poll", new Date(NOW * 1000));
  await rows("INSERT INTO jobs (name, watched_from) VALUES ('ping', '2026-12-17T18:00:00.000Z')");
  expect(await read()).not.toContain("last ping");
  await finishJob(DB, "ping", new Date(NOW * 1000 - 60_000));
  expect(await read()).toContain("Dead-man’s switch: last ping at 6:30 PM.");
});

describe("the hour of the digest", () => {
  const choose = (hour: string) => send(token, "/digest-hour", { hour });
  const chosen = async () =>
    /<option value="(\d+)"\s+selected/.exec(await (await visit(token)).text())?.[1];

  test("is 8 in the morning until somebody chooses another one", async () => {
    expect(await chosen()).toBe("8");
    const response = await choose("18");
    expect([response.status, response.headers.get("Location")]).toEqual([303, "/#digest-hour"]);
    expect(await chosen()).toBe("18");
    expect(await rows("SELECT name, value FROM settings")).toEqual([
      { name: "digest-hour", value: "18" },
    ]);
    expect(await audit()).toEqual([
      { at: AT, who: OWNER, name: "digest-hour", old: "8", new: "18" },
    ]);
  });

  test.each(["", "19", "-1", "8.5", "eight", "08"])("can't be %j", async (hour) => {
    expect((await choose(hour)).status).toBe(400);
    expect(await audit()).toEqual([]);
  });
});
