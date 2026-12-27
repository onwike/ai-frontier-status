import { describe, expect, test } from "vitest";
import type { GatherOptions } from "../../src/collector/gather.ts";
import { poll } from "../../src/collector/poll.ts";
import { latestProbes, probeAll } from "../../src/collector/probe.ts";
import { currentClass } from "../../src/domain/probes.ts";
import { SEED_CATALOG } from "../../src/seed-catalog.ts";
import { savedAnswer } from "./answers.ts";
import { DB, rows, SNAPSHOTS } from "./database.ts";

const at = (minute: number) => new Date(Date.UTC(2026, 11, 27, 7, minute));
const run = (minute: number, fetch: GatherOptions["fetch"]) =>
  probeAll(DB, SEED_CATALOG, at(minute), { fetch, now: () => at(minute) });
const answer =
  (status: number, headers: Record<string, string> = {}) =>
  () =>
    Promise.resolve(new Response(null, { status, headers }));
const classOf = async (reference: string, minute: number) =>
  currentClass((await latestProbes(DB, at(minute))).get(reference), at(minute));

/** What the addresses answered on December 27, 2026. */
test.each([
  ["openai/chatgpt", 200, { "content-type": "text/html" }, "Reachability"],
  ["openai/api", 401, { "content-type": "application/json" }, "Authenticated"],
  ["google/gemini-api", 403, { "content-type": "application/json" }, "Authenticated"],
  ["anthropic/claude-ai", 403, { "cf-mitigated": "challenge" }, "Restricted"],
  ["deepseek/chat", 403, { "content-type": "text/html" }, "Restricted"],
])("%s answers %i and is classed by it", async (reference, status, headers, expected) => {
  await run(1, answer(status, headers));
  expect(await classOf(reference, 2)).toBe(expected);
});

test("two failed probes change nothing, and the third means Down", async () => {
  await run(1, answer(200));
  const failures = [answer(503), () => Promise.reject(new TypeError("no answer")), answer(500)];
  const classes: unknown[] = [];
  for (const [index, fetch] of failures.entries()) {
    await run(6 + index * 5, fetch);
    classes.push(await classOf("openai/api", 6 + index * 5));
  }
  expect(classes).toEqual(["Reachability", "Reachability", "Down"]);
});

test("Down holds until an answer comes, also while a run is due or missing", async () => {
  const silent = () => Promise.reject(new TypeError("no answer"));
  for (const minute of [1, 6, 11, 16]) await run(minute, silent);
  // The run of 7:21 is missing.
  await run(26, silent);
  const classes = await Promise.all([16, 20, 21, 25, 26, 31].map((m) => classOf("openai/api", m)));
  expect(new Set(classes)).toEqual(new Set(["Down"]));
  await run(31, answer(200));
  expect(await classOf("openai/api", 31)).toBe("Reachability");
});

test("results stop counting after 15 minutes", async () => {
  await run(1, answer(200));
  expect(await classOf("openai/api", 16)).toBe("Reachability");
  expect(await classOf("openai/api", 17)).toBeNull();
});

test("a redirect is an answer and isn't followed", async () => {
  const modes = new Set<string | undefined>();
  await run(1, (_, { redirect }) => {
    modes.add(redirect);
    return answer(302, { location: "https://example.com/" })();
  });
  expect([...modes]).toEqual(["manual"]);
  expect(await classOf("openai/api", 1)).toBe("Reachability");
});

test("each probe keeps only the headers that its class depends on", async () => {
  await run(
    1,
    answer(200, { "content-type": "text/html", "set-cookie": "id=1", "x-request-id": "2" }),
  );
  expect(await rows("SELECT DISTINCT headers FROM probes")).toEqual([
    { headers: '{"content-type":"text/html"}' },
  ]);
});

test("each day counts its probes and the responses among them", async () => {
  const silent = () => Promise.reject(new TypeError("no answer"));
  await run(1, answer(200));
  await run(6, answer(500));
  await run(11, silent);
  await run(11, answer(200));
  await run(17 * 60 + 1, answer(200));
  expect(
    await rows("SELECT day, asked, answered FROM probe_days WHERE reference = 'openai/api'"),
  ).toEqual([
    { day: "2026-12-27", asked: 3, answered: 2 },
    { day: "2026-12-28", asked: 1, answered: 1 },
  ]);
});

test("probes change no state and open no incident", async () => {
  await run(1, answer(500));
  expect(await rows("SELECT * FROM states")).toEqual([]);
  expect(await rows("SELECT * FROM incidents")).toEqual([]);
});

describe("probes beside the official states", () => {
  /** A poll in which every status page reports normal operation, except those that don't answer. */
  const pollAt = (minute: number, silent = "nothing") =>
    poll({ db: DB, snapshots: SNAPSHOTS }, SEED_CATALOG, at(minute), {
      fetch: (url) =>
        Promise.resolve(
          url.includes(silent)
            ? new Response("", { status: 500 })
            : new Response(savedAnswer(url) ?? "{}"),
        ),
      now: () => at(minute),
    });
  const compared = () =>
    rows("SELECT compared, agreed FROM probe_days WHERE reference = 'openai/api'");
  const disagreements = () =>
    rows("SELECT started_at, ended_at FROM disagreements WHERE reference = 'openai/api'");

  test("count for the day, and those that disagree in a row raise one disagreement", async () => {
    for (const minute of [1, 6, 11, 16, 21]) {
      await pollAt(minute - 1);
      // The third answer in a row that fails means Down.
      await run(minute, answer(minute === 1 ? 200 : 500));
    }
    expect(await compared()).toEqual([{ compared: 5, agreed: 3 }]);
    expect(await disagreements()).toEqual([{ started_at: at(16).toISOString(), ended_at: null }]);
    await run(21, answer(500));
    expect(await disagreements()).toHaveLength(1);
    await pollAt(25);
    await run(26, answer(200));
    expect(await compared()).toEqual([{ compared: 6, agreed: 4 }]);
    expect(await disagreements()).toEqual([
      { started_at: at(16).toISOString(), ended_at: at(26).toISOString() },
    ]);
  });

  test("don't count while the status page can't be read", async () => {
    await pollAt(0, "status.openai.com");
    await run(1, answer(200));
    expect(await compared()).toEqual([{ compared: 0, agreed: 0 }]);
    expect(await rows("SELECT agrees FROM probes WHERE reference = 'openai/api'")).toEqual([
      { agrees: null },
    ]);
  });
});
