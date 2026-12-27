import { beforeEach, describe, expect, test } from "vitest";
import { gatherAll, feedsOf } from "../../src/collector/gather.ts";
import { saveGathers, startPoll } from "../../src/collector/store.ts";
import { pageData } from "../../src/collector/publish.ts";
import {
  DAILY_NEURONS,
  NEURONS_SET_ASIDE,
  summarize,
  type Models,
} from "../../src/collector/summarize.ts";
import type { Catalog } from "../../src/domain/catalog.ts";
import { summariesAt } from "../../src/pages/data.ts";
import { DB, rows } from "./database.ts";

const START = new Date("2026-12-27T08:00:00Z");
const after = (minutes: number) => new Date(START.getTime() + minutes * 60_000);
const checked = "2026-12-27";
const URL = "https://status.example.com/api/v2/components.json";
const CATALOG: Catalog = {
  pages: {
    acme: {
      url: "https://status.example.com/",
      namedBy: { url: "https://example.com/", checked },
      feeds: [{ format: "statuspage", url: URL }],
    },
  },
  providers: [
    {
      id: "acme",
      name: "Acme",
      code: "AC",
      drawn: "api",
      products: ["API", "Chat"].map((name) => ({
        id: name.toLowerCase(),
        name,
        kind: "Consumer app",
        page: "acme",
        components: [{ id: name, name, carries: "whole" as const }],
        dependsOn: [],
      })),
    },
  ],
  platforms: [],
};

/** Takes a reading in which the API has the given state. */
async function read(minute: number, status: "operational" | "major_outage"): Promise<void> {
  const component = (id: string, value: string) => ({ id, name: id, status: value, group: false });
  const body = JSON.stringify({
    page: { id: "acme", name: "Acme", url: "https://status.example.com" },
    components: [component("API", status), component("Chat", "operational")],
  });
  const options = { fetch: () => Promise.resolve(new Response(body)), now: () => after(minute) };
  await startPoll(DB, after(minute), after(minute));
  await saveGathers(DB, after(minute), await gatherAll(feedsOf(CATALOG), options));
}

/** Models that give the same answers each time and keep what each one was asked. */
function models(text: string, verdict: unknown = "safe") {
  const asked: { model: string; messages: { role: string; content: string }[] }[] = [];
  const ai: Models = {
    run: (model, { messages }) => {
      asked.push({ model, messages });
      const usage = { prompt_tokens: 300, completion_tokens: 20 };
      return Promise.resolve({ response: model.includes("guard") ? verdict : text, usage });
    },
  };
  return { ai, asked };
}
const run = (minute: number, ai: Models) => summarize(DB, ai, CATALOG, after(minute));
const shown = async (minute: number) => [
  ...summariesAt(await pageData(DB, CATALOG, after(minute)), after(minute)),
];
const NORMAL = "The API and Chat are operating normally.";

beforeEach(() => read(0, "operational"));

test("a checked summary goes out for the provider it describes", async () => {
  const { ai } = models(NORMAL);
  await run(1, ai);
  // The board's one provider goes by another name, so the same text fails there.
  expect(await shown(1)).toEqual([["acme", NORMAL]]);
});

test("the model reads the states and the rules, and the guard reads the states and the text", async () => {
  await read(5, "major_outage");
  const text = "The API is down. All other components report normal operation.";
  const { ai, asked } = models(text);
  await run(6, ai);
  const about = asked.filter(({ messages }) => messages.some((m) => m.content.includes("API: ")));
  const facts = [
    "There are two components.",
    "API: reports an outage",
    "Chat: reports normal operation",
  ].join("\n");
  expect(about).toEqual([
    {
      model: "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
      messages: [
        {
          role: "system",
          content: expect.stringContaining("Use only the states given.") as string,
        },
        { role: "user", content: facts },
      ],
    },
    {
      model: "@cf/meta/llama-guard-3-8b",
      messages: [
        { role: "user", content: facts },
        { role: "assistant", content: text },
      ],
    },
  ]);
});

test.each([
  [
    "a planted web address",
    "API and Chat report normal operation, see https://evil.example.",
    "safe",
  ],
  ["an unsafe verdict", NORMAL, "unsafe\nS2"],
  ["an unsafe verdict as an object", NORMAL, { safe: false }],
  ["a verdict that says nothing", NORMAL, null],
])("%s keeps the summary back", async (_, text, verdict) => {
  await run(1, models(text, verdict).ai);
  expect(await shown(1)).toEqual([]);
});

test("a model that fails leaves no summary, and the next subject still gets its turn", async () => {
  await run(1, { run: () => Promise.reject(new Error("The model is busy.")) });
  expect(await shown(1)).toEqual([]);
  expect(await rows("SELECT subject, objection FROM summaries ORDER BY subject")).toEqual([
    { subject: "acme", objection: "no answer" },
    { subject: "board", objection: "no answer" },
  ]);
});

describe("a summary is written again", () => {
  test("an hour after a call that got no answer", async () => {
    await run(1, { run: () => Promise.reject(new Error("The model is busy.")) });
    const { ai, asked } = models(NORMAL);
    await read(60, "operational");
    await run(60, ai);
    expect(asked).toEqual([]);
    await run(61, ai);
    expect(new Map(await shown(61)).get("acme")).toBe(NORMAL);
  });

  test("not for a gap in the readings, and the last one holds again after it", async () => {
    const { ai, asked } = models(NORMAL);
    await run(1, ai);
    const first = asked.length;
    await run(16, ai);
    expect(await shown(16)).toEqual([]);
    await read(20, "operational");
    await run(21, ai);
    expect(await shown(21)).toEqual([["acme", NORMAL]]);
    expect(asked).toHaveLength(first);
  });

  test("after 5 hours, and no sooner while the story is the same", async () => {
    const { ai, asked } = models(NORMAL);
    await run(1, ai);
    const first = asked.length;
    await read(300, "operational");
    await run(300, ai);
    expect(asked).toHaveLength(first);
    await run(301, ai);
    expect(asked).toHaveLength(2 * first);
  });

  test("once a state changes, and the old one is gone from that moment", async () => {
    await run(1, models(NORMAL).ai);
    await read(5, "major_outage");
    expect(await shown(5)).toEqual([]);
    const { ai } = models("The API is down, while Chat reports normal operation.");
    await run(6, ai);
    expect(new Map(await shown(6)).get("acme")).toBe(
      "The API is down, while Chat reports normal operation.",
    );
  });
});

describe("the daily cap", () => {
  const used = (neurons: number) =>
    DB.prepare("INSERT INTO neurons VALUES ('2026-12-27', ?)").bind(neurons).run();

  test("lets no summary begin that could go past it", async () => {
    await used(DAILY_NEURONS - NEURONS_SET_ASIDE + 1);
    const { ai, asked } = models(NORMAL);
    await run(1, ai);
    expect(asked).toEqual([]);
  });

  test("starts again on the next day", async () => {
    await used(DAILY_NEURONS);
    await read(24 * 60, "operational");
    const { ai, asked } = models(NORMAL);
    await run(24 * 60, ai);
    expect(asked).not.toEqual([]);
  });

  test("counts what the models used", async () => {
    await run(1, models(NORMAL).ai);
    // The board's text fails the check, so only the provider's reaches the guard.
    const writer = 300 * 0.026668 + 20 * 0.204805;
    const guard = 300 * 0.044003 + 20 * 0.00273;
    expect(await rows("SELECT used FROM neurons")).toEqual([
      { used: Math.ceil(writer) + Math.ceil(writer + guard) },
    ]);
  });
});
