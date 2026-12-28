import { afterAll, afterEach, beforeAll, expect, test, vi } from "vitest";
import type { Gather } from "../../src/collector/gather.ts";
import { saveGathers, startPoll } from "../../src/collector/store.ts";
import { FALLBACKS_KEY } from "../../src/site/content.ts";
import { DB, PAGES } from "../collector/database.ts";
import { compact, wordsOf } from "../looks/markup.ts";
import { makeKey, NOW, publishKeys, tokenOf } from "./access.ts";
import { ENV, visit } from "./visit.ts";

let token: string;
beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOW * 1000 });
  const key = await makeKey("diagnostics");
  await publishKeys(key);
  token = await tokenOf(key);
});
afterEach(() => vi.restoreAllMocks());
afterAll(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

/** The words of the section about what went wrong. */
async function read(env = ENV): Promise<string> {
  const page = compact(await (await visit(token, "/", {}, env)).text());
  return wordsOf(/<section id="diagnostics".*?<\/section>/.exec(page)?.[0] ?? "");
}
const fill = (statement: string) => DB.prepare(statement).run();

/** Saves what a poll got from its feeds: a good reading with the status 200, and a refusal with any other. */
async function poll(time: string, answers: Readonly<Record<string, number>>): Promise<void> {
  const at = new Date(`2026-12-17T${time}Z`);
  const good = { outcome: "read", reading: { states: new Map(), unnamed: "Operational" } } as const;
  await startPoll(DB, at, at);
  const gathers = Object.entries(answers).map(([url, status]): Gather =>
    status === 200
      ? { url, at, ...good }
      : { url, at, outcome: "refused", status, detail: `HTTP ${String(status)}` },
  );
  await saveGathers(DB, at, gathers);
}

test("a source whose last gathering failed shows how, and when it last gave a reading", async () => {
  await poll("18:20:00", { "https://a.example.com": 200, "https://b.example.com": 500 });
  await poll("18:25:00", {
    "https://a.example.com": 503,
    "https://b.example.com": 200,
    "https://c.example.com": 404,
  });
  await fill(
    `INSERT INTO histories (page, watched_from, read_at, problem) VALUES
     ('claude', '2026-12-01', '2026-12-16T18:25:00.000Z', NULL),
     ('openai', '2026-12-01', '2026-12-16T18:25:00.000Z', 'timeout: 10000 ms'),
     ('a page that is no longer in the catalog', '2026-12-01', NULL, 'refused: HTTP 404')`,
  );
  await fill(
    `INSERT INTO bills (source, watched_from, as_of, problem) VALUES
     ('anthropic', '2026-12-01', '2026-12-17T18:04:00.000Z', NULL),
     ('openai', '2026-12-01', '2026-12-17T16:04:00.000Z', 'refused: HTTP 401')`,
  );
  expect(await read()).toBe(
    "Diagnostics Failed source Last reading " +
      "https://a.example.com Refused: HTTP 503 Dec 17, 6:20 PM " +
      "https://c.example.com Refused: HTTP 404 No data " +
      "https://status.openai.com/api/v2/incidents.json Timeout: 10000 ms Dec 16, 6:25 PM " +
      "OpenAI bill Refused: HTTP 401 Dec 17, 4:04 PM",
  );
});

test("a problem that the collector describes comes with the apostrophes of the pages", async () => {
  await fill(
    `INSERT INTO bills (source, watched_from, problem) VALUES
     ('anthropic', '2026-12-01', 'malformed: data[0] isn''t an object.'),
     ('workers-ai', '2026-12-01', 'unreachable: The connection failed.')`,
  );
  expect(await read()).toBe(
    "Diagnostics Failed source Last reading " +
      "Anthropic bill Malformed: data[0] isn’t an object. No data " +
      "Workers AI bill Unreachable: The connection failed. No data",
  );
});

test("an alarm shows while it's open", async () => {
  await fill(
    `INSERT INTO alarms (kind, subject, raised_at, cleared_at) VALUES
     ('overdue job', 'poll', '2026-12-17T17:02:00.000Z', NULL),
     ('overdue job', 'real-requests', '2026-12-17T17:01:00.000Z', NULL),
     ('stale source', 'https://a.example.com', '2026-12-17T18:02:00.000Z', NULL),
     ('missing component', 'embeddings (e1) on cohere', '2026-12-17T16:03:00.000Z', NULL),
     ('missing source', 'https://b.example.com', '2026-12-17T16:02:00.000Z', '2026-12-17T16:07:00.000Z')`,
  );
  expect(await read()).toBe(
    "Diagnostics Open alarm Raised " +
      "https://a.example.com Stale source Dec 17, 6:02 PM " +
      "Poller Overdue job Dec 17, 5:02 PM " +
      "Real-request probes Overdue job Dec 17, 5:01 PM " +
      "embeddings (e1) on cohere Missing component Dec 17, 4:03 PM",
  );
});

test("a summary that is missing shows the reason for a day after the last try", async () => {
  await fill(
    `INSERT INTO summaries (subject, posture, text, objection, written_at) VALUES
     ('board', '{}', NULL, 'not its facts', '2026-12-17T18:03:00.000Z'),
     ('spacexsi', '{}', NULL, 'unsafe', '2026-12-17T18:02:00.000Z'),
     ('google', '{}', NULL, 'no answer', '2026-12-16T18:32:00.000Z'),
     ('anthropic', '{}', NULL, 'no answer', '2026-12-16T18:30:00.000Z'),
     ('openai', '{}', 'Every component reports normal operation.', NULL, '2026-12-17T18:03:00.000Z')`,
  );
  expect(await read()).toBe(
    "Diagnostics Missing summary Last try " +
      "Live board Wrong or missing facts Dec 17, 6:03 PM " +
      "SpaceXSI Failed safety check Dec 17, 6:02 PM " +
      "Google Gemini No answer Dec 16, 6:32 PM",
  );
});

test("each time that the site fell back to its default look has a line for a week", async () => {
  const times = [
    "2026-12-17T18:12:00.000Z",
    "2026-12-10T18:32:00.000Z",
    "2026-12-10T18:30:00.000Z",
  ];
  await PAGES.put(FALLBACKS_KEY, JSON.stringify(times));
  expect(await read()).toBe(
    "Diagnostics Look fallback Time Chart Dec 17, 6:12 PM Chart Dec 10, 6:32 PM",
  );
});

test("a store that is away leaves the rest of the console as it is", async () => {
  const error = vi.spyOn(console, "error").mockReturnValue();
  const get = () => Promise.reject(new Error("The store is away."));
  const away = { ...ENV, PAGES: { get } as unknown as KVNamespace };
  expect(await read(away)).toBe("Diagnostics Look fallback Time Chart No data");
  expect(error).toHaveBeenCalledOnce();
});

test("the section says when nothing is wrong", async () => {
  await poll("18:25:00", { "https://a.example.com": 200 });
  expect(await read()).toBe("Diagnostics No entries.");
});
