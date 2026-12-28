import { afterAll, afterEach, beforeAll, describe, expect, test, vi } from "vitest";
import type { Gather } from "../../src/collector/gather.ts";
import { scanLogs } from "../../src/collector/log-scan.ts";
import { sendRealRequests, type ModelSecrets } from "../../src/collector/real-requests.ts";
import { saveGathers, startPoll } from "../../src/collector/store.ts";
import { FALLBACKS_KEY } from "../../src/site/content.ts";
import { DB, PAGES, setting } from "../collector/database.ts";
import { entry, logsWith, WORKERS } from "../collector/logs.ts";
import { sampleAnswer } from "../collector/model-apis.ts";
import { compact, expectWholeMarkup, wordsOf } from "../looks/markup.ts";
import { PAYLOADS } from "../pages/messages.ts";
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

/** The section about what went wrong. */
async function section(env = ENV): Promise<string> {
  const page = compact(await (await visit(token, "/", {}, env)).text());
  return /<section id="diagnostics".*?<\/section>/.exec(page)?.[0] ?? "";
}
const read = async (env = ENV) => wordsOf(await section(env));
const fill = (statement: string) => DB.prepare(statement).run();

/** Saves what a poll got from its feeds: a good reading with 200, nothing with 0, else a refusal. */
async function poll(time: string, answers: Readonly<Record<string, number>>): Promise<void> {
  const at = new Date(`2026-12-${time}Z`);
  const good = { outcome: "read", reading: { states: new Map(), unnamed: "Operational" } } as const;
  await startPoll(DB, at, at);
  const lost = { outcome: "unreachable", detail: "The connection failed." } as const;
  const gathers = Object.entries(answers).map(([url, status]): Gather => {
    if (status === 0) return { url, at, ...lost };
    if (status === 200) return { url, at, ...good };
    return { url, at, outcome: "refused", status, detail: `HTTP ${String(status)}` };
  });
  await saveGathers(DB, at, gathers);
}

test("a source whose last gathering failed shows how, and when it last gave a reading", async () => {
  await poll("17T18:20:00", { "https://a.example.com": 200, "https://b.example.com": 500 });
  await poll("17T18:25:00", {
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
      "OpenAI bill Refused: HTTP 401 Dec 17, 4:04 PM " +
      "Failed source, last seven days Last failure " +
      "https://a.example.com Refused: HTTP 503, one time Dec 17, 6:25 PM " +
      "https://c.example.com Refused: HTTP 404, one time Dec 17, 6:25 PM " +
      "https://b.example.com Refused: HTTP 500, one time Dec 17, 6:20 PM",
  );
});

describe("the sources that failed in the last seven days", () => {
  const url = "https://a.example.com";

  test("have a line for each reason, with how often and when last, also once they're back", async () => {
    await poll("10T18:25:00", { [url]: 500 });
    await poll("10T18:35:00", { [url]: 503 });
    await poll("16T11:00:00", { [url]: 503 });
    await poll("17T10:00:00", { [url]: 404 });
    await poll("17T10:05:00", { [url]: 503 });
    await poll("17T10:10:00", { [url]: 0 });
    await poll("17T10:15:00", { [url]: 200 });
    expect(await read()).toBe(
      "Diagnostics Failed source, last seven days Last failure " +
        "https://a.example.com Unreachable: The connection failed, one time Dec 17, 10:10 AM " +
        "https://a.example.com Refused: HTTP 503, three times Dec 17, 10:05 AM " +
        "https://a.example.com Refused: HTTP 404, one time Dec 17, 10:00 AM",
    );
  });

  test("have 50 lines at most", async () => {
    const urls = Array.from({ length: 51 }, (_, index) => `${url}/${String(index)}`);
    await poll("17T10:00:00", Object.fromEntries(urls.map((one) => [one, 500])));
    await poll("17T10:05:00", Object.fromEntries(urls.map((one) => [one, 200])));
    expect((await read()).match(/HTTP 500, one time/g)).toHaveLength(50);
  });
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

describe("what the log scan found", () => {
  const find = DB.prepare(
    `INSERT INTO findings (worker, level, pattern, message, first_at, last_at, count)
     VALUES ('ai-frontier-status', ?, ?2, ?2, '2026-12-01T00:00:00.000Z', ?, ?)`,
  );

  test("shows with its latest entry, as long as that's within seven days", async () => {
    await DB.batch([
      find.bind("error", "HTTP 500", "2026-12-16T10:59:00.000Z", 1),
      find.bind("warning", "There is no page data yet.", "2026-12-17T10:59:00.000Z", 1234),
      find.bind("error", "HTTP 404", "2026-12-10T18:31:00.000Z", 2),
      find.bind("error", "HTTP 403", "2026-12-10T18:29:00.000Z", 2),
    ]);
    expect(await read()).toBe(
      "Diagnostics Log entry Time " +
        "There is no page data yet. warning in ai-frontier-status, 1,234 times Dec 17, 10:59 AM " +
        "HTTP 500 error in ai-frontier-status, one time Dec 16, 10:59 AM " +
        "HTTP 404 error in ai-frontier-status, two times Dec 10, 6:31 PM",
    );
  });

  test("has 50 lines at most", async () => {
    const minutes = Array.from({ length: 51 }, (_, minute) => String(minute).padStart(2, "0"));
    await DB.batch(
      minutes.map((minute) =>
        find.bind("error", `Finding ${minute}.`, `2026-12-17T10:${minute}:00.000Z`, 1),
      ),
    );
    const shown = (await read()).match(/Finding \d\d/g);
    expect(shown).toHaveLength(50);
    expect(shown).not.toContain("Finding 00");
  });

  test("is plain text, whatever a Worker logged", async () => {
    const entries = PAYLOADS.map((words, index) =>
      entry({ words: String.fromCharCode(65 + index) + words }),
    );
    await scanLogs(DB, logsWith(...entries).logs, WORKERS, new Date(NOW * 1000));
    const table = await section();
    expectWholeMarkup(table);
    const [, plain, ...others] = table.match(/<tr>.*?<\/tr>/g) ?? [];
    expect(others).toHaveLength(PAYLOADS.length - 1);
    const tagsOf = (row = "") => row.match(/<[^>]+>/g);
    for (const row of others) expect(tagsOf(row)).toEqual(tagsOf(plain));
    expect(wordsOf(table)).not.toMatch(/[a-z]\.com|[a-z]@[a-z]|:\/\/|555-0100|\u202e|\0/);
  });
});

describe("the last real request to each provider", () => {
  const TABLE = "Diagnostics Last real request Time ";
  const OPENAI: ModelSecrets = { OPENAI_API_KEY: "openai-key" };
  const BOTH: ModelSecrets = { ...OPENAI, ANTHROPIC_API_KEY: "anthropic-key" };
  /** The request of an hour, which goes out nine minutes into it. */
  const save = DB.prepare(
    `INSERT INTO real_requests (hour, sent_at, provider, model, answered_ms, tokens, nanos, problem)
     VALUES ('2026-12-17T' || ?1 || ':00:00.000Z', '2026-12-17T' || ?1 || ':09:00.000Z', 'openai',
       ?2, ?3, ?4, ?5, ?6)`,
  );

  /** Sends the requests of an hour. OpenAI refuses its key, and the others answer after 640 ms. */
  async function send(hour: string, keys: ModelSecrets): Promise<void> {
    await setting("real-requests", true);
    await setting("monthly-limit", 5);
    const at = new Date(`2026-12-17T${hour}:09:00.000Z`);
    let now = at;
    const fetch = (url: string) => {
      if (url.includes("openai")) return Promise.resolve(new Response("{}", { status: 401 }));
      now = new Date(at.getTime() + 640);
      return Promise.resolve(new Response(sampleAnswer(url)));
    };
    await sendRealRequests(DB, keys, at, { fetch, now: () => now });
  }

  test("shows the time and the tokens of its answer, or why none came, wherever there's a key", async () => {
    await send("18", BOTH);
    expect(await read()).toBe(
      `${TABLE}Anthropic, claude-haiku-5-5 640 ms, 2,598 tokens Dec 17, 6:09 PM ` +
        "OpenAI, gpt-6-luna Refused: HTTP 401 Dec 17, 6:09 PM",
    );
  });

  test("is the newest of each provider, even when their hours differ", async () => {
    await send("17", BOTH);
    await send("18", OPENAI);
    expect(await read()).toBe(
      `${TABLE}Anthropic, claude-haiku-5-5 640 ms, 2,598 tokens Dec 17, 5:09 PM ` +
        "OpenAI, gpt-6-luna Refused: HTTP 401 Dec 17, 6:09 PM",
    );
  });

  test("says when an answer came without a text", async () => {
    await save.bind("18", "gpt-6-luna", 640, 292, 131_600, "no text").run();
    expect(await read()).toBe(`${TABLE}OpenAI, gpt-6-luna No text Dec 17, 6:09 PM`);
  });

  test("stays until the next one is over", async () => {
    await DB.batch([
      save.bind("16", "first", 640, 52, 11_600, null),
      save.bind("17", "second", 1_240, null, 228_000, null),
      save.bind("18", "third", null, null, null, null),
    ]);
    expect(await read()).toBe(`${TABLE}OpenAI, second 1,240 ms Dec 17, 5:09 PM`);
  });

  test("stays text, whatever its reason holds", async () => {
    const reason = `malformed: <img src="x" onerror="hit()"> isn't a list.`;
    await save.bind("18", "<b>model</b>", null, null, 228_000, reason).run();
    expect(await read()).toBe(
      `${TABLE}OpenAI, <b>model</b> ` +
        `Malformed: <img src="x" onerror="hit()"> isn’t a list. Dec 17, 6:09 PM`,
    );
  });
});

test("a store that is away leaves the rest of the console as it is", async () => {
  const error = vi.spyOn(console, "error").mockReturnValue();
  const get = () => Promise.reject(new Error("The store is away."));
  const away = { ...ENV, PAGES: { get } as unknown as KVNamespace };
  expect(await read(away)).toBe("Diagnostics Look fallback Time Chart No data");
  expect(error).toHaveBeenCalledOnce();
});

test("the section says when nothing is wrong", async () => {
  await poll("17T18:25:00", { "https://a.example.com": 200 });
  expect(await read()).toBe("Diagnostics No entries.");
});
