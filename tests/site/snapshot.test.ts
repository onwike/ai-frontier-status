import { createExecutionContext } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { expireSnapshots, saveSnapshot } from "../../src/collector/snapshots.ts";
import type { State } from "../../src/domain/state.ts";
import site from "../../src/site/index.ts";
import { PAGES, SNAPSHOTS } from "../collector/database.ts";

/** The time this many minutes after 6 PM UTC. */
const at = (minute: number) => new Date(Date.parse("2026-12-17T18:00:00.000Z") + minute * 60_000);
const SECOND = 1 / 60;
const DAY = 24 * 60;

const poll = (minute: number, state: State) =>
  saveSnapshot(
    SNAPSHOTS,
    at(minute),
    [],
    new Map<string, State>([
      ["openai/api", state],
      ["openai", state],
      ["aws", "Not listed"],
    ]),
  );
const ORIGIN = "https://status.example.com";
const ASSETS = {
  fetch: () => Promise.resolve(Response.json({ chart: {} })),
} as unknown as Fetcher;
const visit = (query: string, snapshots: Pick<R2Bucket, "head"> = SNAPSHOTS) =>
  site.fetch(
    new Request(`${ORIGIN}/api/snapshot${query}`) as never,
    { PAGES, SNAPSHOTS: snapshots, ASSETS, ORIGIN, ROBOTS: "all" },
    createExecutionContext(),
  );
const ask = (time: Date, snapshots?: Pick<R2Bucket, "head">) =>
  visit(`?at=${String(time.getTime() / 1000)}`, snapshots);
/** The poll and the state of one product at a time, or the status of an answer without them. */
const found = async (time: Date) => {
  const answer = await ask(time);
  if (answer.status !== 200) return answer.status;
  const { scheduled_at, states } = await answer.json<{
    scheduled_at: string;
    states: Record<string, string>;
  }>();
  return [scheduled_at.slice(11, 16), states["openai/api"]];
};
/** An answer without a snapshot is empty, and nobody keeps it. */
const expectEmpty = async (answer: Response, status: number) => {
  expect([answer.status, await answer.text()]).toEqual([status, ""]);
  expect(Object.fromEntries(answer.headers)).toEqual({
    "cache-control": "no-store",
    "content-security-policy": "default-src 'none'",
    "access-control-allow-origin": "*",
    "strict-transport-security": "max-age=31536000; includeSubDomains",
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer",
    "permissions-policy": "camera=(), geolocation=(), microphone=(), payment=(), usb=()",
    "cross-origin-opener-policy": "same-origin",
  });
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: at(DAY) });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

test("a snapshot holds the time for which its poll was due, and the state of everything", async () => {
  await poll(0, "Degraded");
  const answer = await ask(at(2));
  expect(answer.status).toBe(200);
  expect(await answer.json()).toEqual({
    scheduled_at: "2026-12-17T18:00:00.000Z",
    states: { "openai/api": "degraded", openai: "degraded", aws: "not listed" },
  });
});

describe("a time gets", () => {
  test("the last poll that was due by then, whether it found trouble or none", async () => {
    await poll(0, "Operational");
    await poll(5, "Down");
    await poll(10, "Operational");
    expect(await found(at(5 - SECOND))).toEqual(["18:00", "operational"]);
    expect(await found(at(5))).toEqual(["18:05", "down"]);
    expect(await found(at(10 - SECOND))).toEqual(["18:05", "down"]);
    expect(await found(at(10))).toEqual(["18:10", "operational"]);
  });

  test("the poll of this very moment", async () => {
    await poll(DAY, "Down");
    expect(await found(at(DAY))).toEqual(["18:00", "down"]);
  });

  test("the poll before while its own is missing, for 15 minutes", async () => {
    await poll(0, "Down");
    expect(await found(at(15))).toEqual(["18:00", "down"]);
    expect(await found(at(15 + SECOND))).toBe(404);
  });

  test("nothing once its own snapshot has gone after 30 days", async () => {
    await poll(0, "Down");
    await poll(5, "Operational");
    const now = at(30 * DAY + 6);
    vi.setSystemTime(now);
    await expireSnapshots(SNAPSHOTS, now);
    expect(await found(at(2))).toEqual(["18:00", "down"]);
    expect(await found(at(8))).toBe(404);
  });

  test("its snapshot by name, with two reads at most", async () => {
    await poll(0, "Operational");
    const head = vi.fn((key: string) => SNAPSHOTS.head(key));
    await ask(at(2), { head });
    expect(head.mock.calls.flat()).toEqual([
      "trouble/2026-12-17T18:00:00.000Z.json.gz",
      "quiet/2026-12-17T18:00:00.000Z.json.gz",
    ]);
  });
});

test("an answer counts for good once its time is more than 15 minutes ago", async () => {
  await poll(0, "Operational");
  const copies = async (minute: number, now: Date) => {
    vi.setSystemTime(now);
    return (await ask(at(minute))).headers.get("Cache-Control");
  };
  expect(await copies(0, at(15))).toBe("public, max-age=60");
  expect(await copies(0, at(15 + SECOND))).toBe("public, max-age=31536000, immutable");
  // The poll of 6:10 PM can still be on its way.
  expect(await copies(10, at(16))).toBe("public, max-age=60");
});

test.each([
  ["no time", ""],
  ["an empty time", "?at="],
  ["a blank", "?at=%20"],
  ["a word", "?at=yesterday"],
  ["a second from now", `?at=${String(at(DAY + SECOND).getTime() / 1000)}`],
  ["a time far ahead", `?at=${"9".repeat(30)}`],
  ["a time far back", `?at=-${"9".repeat(30)}`],
])("%s gets a plain 404 without a look at the snapshots", async (_, query) => {
  const head = vi.fn(() => Promise.resolve(null));
  await expectEmpty(await visit(query, { head }), 404);
  expect(head).not.toHaveBeenCalled();
});

test.each([
  ["before the first snapshot", at(-10)],
  ["before 1970", new Date(-1_797_532_200_000)],
])("a time %s gets a plain 404", async (_, time) => {
  await poll(0, "Operational");
  await expectEmpty(await ask(time), 404);
});

/** Puts a snapshot of 6 PM UTC with this beside its answers. */
const save = (customMetadata: Record<string, string>) =>
  SNAPSHOTS.put("quiet/2026-12-17T18:00:00.000Z.json.gz", "", { customMetadata });

test("a snapshot without states gets a plain 404", async () => {
  await save({});
  await expectEmpty(await ask(at(2)), 404);
});

describe("the address answers 503, and nobody keeps the answer,", () => {
  test("while the states of a snapshot are no JSON", async () => {
    const errors = vi.spyOn(console, "error").mockReturnValue();
    await save({ states: "<html>" });
    await expectEmpty(await ask(at(2)), 503);
    expect(errors).toHaveBeenCalledOnce();
  });

  test("while the storage fails", async () => {
    vi.spyOn(console, "error").mockReturnValue();
    const head = () => Promise.reject(new Error("No storage"));
    await expectEmpty(await ask(at(2), { head }), 503);
  });
});
