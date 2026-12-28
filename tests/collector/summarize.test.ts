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
import { DOLLAR } from "../../src/domain/spending.ts";
import { summariesAt } from "../../src/pages/data.ts";
import { DB, rows, setting } from "./database.ts";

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
    {
      id: "bolt",
      name: "Bolt",
      code: "BO",
      drawn: "chat",
      products: [
        {
          id: "chat",
          name: "Bolt Chat",
          kind: "Consumer app",
          page: "acme",
          components: [{ id: "Chat", name: "Chat", carries: "whole" as const }],
          dependsOn: [],
        },
      ],
    },
  ],
  platforms: [],
};

/** Takes a reading in which the API has the given state. */
async function read(
  minute: number,
  status: "operational" | "degraded_performance" | "major_outage",
  chat: "operational" | "major_outage" = "operational",
): Promise<void> {
  const component = (id: string, value: string) => ({ id, name: id, status: value, group: false });
  const body = JSON.stringify({
    page: { id: "acme", name: "Acme", url: "https://status.example.com" },
    components: [component("API", status), component("Chat", chat)],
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
const OUTAGE = "API is down and the other component reports normal operation.";

beforeEach(() => read(0, "major_outage"));

test("a checked summary goes out for the provider it describes", async () => {
  const { ai } = models(OUTAGE);
  await run(1, ai);
  // The board names providers and not components, so the same text fails there.
  expect(await shown(1)).toEqual([["acme", OUTAGE]]);
});

test("the model reads the facts and the rules, and the guard reads the facts and the text", async () => {
  const { ai, asked } = models(OUTAGE);
  await run(1, ai);
  const about = asked.filter(({ messages }) => messages.some((m) => m.content.includes("API")));
  const facts = "API is down.\nThe other component reports normal operation.";
  expect(about).toEqual([
    {
      model: "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
      messages: [
        {
          role: "system",
          content: expect.stringContaining("exactly as the facts give them") as string,
        },
        { role: "user", content: facts },
      ],
    },
    {
      model: "@cf/meta/llama-guard-3-8b",
      messages: [
        { role: "user", content: facts },
        { role: "assistant", content: OUTAGE },
      ],
    },
  ]);
});

test.each(["operational", "major_outage"] as const)(
  "the model isn’t asked while every component reports %s",
  async (status) => {
    await read(5, status, status);
    const { ai, asked } = models("Both components report normal operation.");
    await run(6, ai);
    expect(asked).toEqual([]);
    expect(await shown(6)).toEqual([]);
  },
);

test("a board with a provider that isn't listed gets no summary", async () => {
  const unlisted = CATALOG.providers.slice(1).map((bolt) => ({
    ...bolt,
    id: "core",
    name: "Core",
    products: bolt.products.map((product) => ({
      ...product,
      components: [{ id: "Gone", name: "Gone" }],
    })),
  }));
  const catalog = { ...CATALOG, providers: [...CATALOG.providers, ...unlisted] };
  await summarize(DB, models(OUTAGE).ai, catalog, after(1));
  expect(await rows("SELECT subject FROM summaries")).toEqual([{ subject: "acme" }]);
});

test.each([
  ["a planted web address", OUTAGE.replace(".", ", see https://evil.example."), "safe"],
  ["an unsafe verdict", OUTAGE, "unsafe\nS2"],
  ["an unsafe verdict as an object", OUTAGE, { safe: false }],
  ["a verdict that says nothing", OUTAGE, null],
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

describe("a run has its answers", () => {
  const silent: Models = { run: () => Promise.reject(new Error("The model is busy.")) };

  test("once a model has answered for every summary that is due", async () => {
    expect(await run(1, silent)).toBe(false);
    await read(60, "major_outage");
    expect(await run(60, silent)).toBe(false);
    expect(await run(61, models(OUTAGE).ai)).toBe(true);
    expect(await run(66, silent)).toBe(true);
  });

  test("as soon as no summary is due any more", async () => {
    expect(await run(1, silent)).toBe(false);
    await read(5, "operational");
    expect(await run(6, silent)).toBe(true);
  });

  test("only while a due summary still fits the day's cap and the month's limit", async () => {
    await DB.prepare("INSERT INTO neurons VALUES ('2026-12-27', ?)").bind(DAILY_NEURONS).run();
    expect(await run(1, models(OUTAGE).ai)).toBe(false);
    await DB.prepare("DELETE FROM neurons").run();
    await setting("monthly-limit", 0);
    expect(await run(1, models(OUTAGE).ai)).toBe(false);
  });
});

describe("a summary is written again", () => {
  test("an hour after a call that got no answer", async () => {
    await run(1, { run: () => Promise.reject(new Error("The model is busy.")) });
    const { ai, asked } = models(OUTAGE);
    await read(60, "major_outage");
    await run(60, ai);
    expect(asked).toEqual([]);
    await run(61, ai);
    expect(new Map(await shown(61)).get("acme")).toBe(OUTAGE);
  });

  test("not for a gap in the readings, and the last one holds again after it", async () => {
    const { ai, asked } = models(OUTAGE);
    await run(1, ai);
    const first = asked.length;
    await run(16, ai);
    expect(await shown(16)).toEqual([]);
    await read(20, "major_outage");
    await run(21, ai);
    expect(await shown(21)).toEqual([["acme", OUTAGE]]);
    expect(asked).toHaveLength(first);
  });

  test("after 5 hours, and no sooner while the story is the same", async () => {
    const { ai, asked } = models(OUTAGE);
    await run(1, ai);
    const first = asked.length;
    await read(300, "major_outage");
    await run(300, ai);
    expect(asked).toHaveLength(first);
    await run(301, ai);
    expect(asked).toHaveLength(2 * first);
  });

  test("once a state changes, and the old one is gone from that moment", async () => {
    await run(1, models(OUTAGE).ai);
    await read(5, "degraded_performance");
    expect(await shown(5)).toEqual([]);
    const text = OUTAGE.replace("is down", "reports degraded performance");
    await run(6, models(text).ai);
    expect(await shown(6)).toEqual([["acme", text]]);
  });
});

describe("the daily cap", () => {
  const used = (neurons: number) =>
    DB.prepare("INSERT INTO neurons VALUES ('2026-12-27', ?)").bind(neurons).run();

  test("lets no summary begin that could go past it", async () => {
    await used(DAILY_NEURONS - NEURONS_SET_ASIDE + 1);
    const { ai, asked } = models(OUTAGE);
    await run(1, ai);
    expect(asked).toEqual([]);
  });

  test("starts again on the next day", async () => {
    await used(DAILY_NEURONS);
    await read(24 * 60, "major_outage");
    const { ai, asked } = models(OUTAGE);
    await run(24 * 60, ai);
    expect(asked).not.toEqual([]);
  });

  test("counts what the models used", async () => {
    await run(1, models(OUTAGE).ai);
    // The board's text fails the check, so only the provider's reaches the guard.
    const writer = 300 * 0.026668 + 20 * 0.204805;
    const guard = 300 * 0.044003 + 20 * 0.00273;
    expect(await rows("SELECT used FROM neurons")).toEqual([
      { used: Math.ceil(writer) + Math.ceil(writer + guard) },
    ]);
  });
});

describe("the cost", () => {
  const costs = () => rows("SELECT day, source, nanos, tokens FROM costs");
  const spend = (dollars: number) =>
    DB.prepare("INSERT INTO costs (day, source, nanos, tokens) VALUES ('2026-12-01', 'acme', ?, 0)")
      .bind(dollars * DOLLAR)
      .run();

  test("of the summaries is the price of their neurons", async () => {
    await run(1, models(OUTAGE).ai);
    const [neurons] = await rows<{ used: number }>("SELECT used FROM neurons");
    // The two summaries take three calls, because the board's text never reaches the guard.
    expect(await costs()).toEqual([
      {
        day: "2026-12-27",
        source: "workers-ai",
        nanos: (neurons?.used ?? 0) * 11_000,
        tokens: 3 * 320,
      },
    ]);
  });

  test("of a call without a count is all that was set aside for it", async () => {
    await run(1, { run: () => Promise.reject(new Error("The model is busy.")) });
    expect(await costs()).toEqual([
      {
        day: "2026-12-27",
        source: "workers-ai",
        nanos: 2 * NEURONS_SET_ASIDE * 11_000,
        tokens: 0,
      },
    ]);
  });

  test("is zero when the daily cap keeps the summary back", async () => {
    await DB.prepare("INSERT INTO neurons VALUES ('2026-12-27', ?)").bind(DAILY_NEURONS).run();
    await run(1, models(OUTAGE).ai);
    expect(await costs()).toEqual([
      { day: "2026-12-27", source: "workers-ai", nanos: 0, tokens: 0 },
    ]);
  });

  test("stays within the monthly limit once there is one", async () => {
    await spend(4.999);
    await setting("monthly-limit", 5);
    const { ai, asked } = models(OUTAGE);
    await run(1, ai);
    expect(asked).toEqual([]);
    await setting("monthly-limit", 6);
    await run(2, ai);
    expect(asked).toHaveLength(3);
  });
});

test("no model is asked while the switch for summaries is off", async () => {
  const { ai, asked } = models(OUTAGE);
  await setting("summaries", false);
  await run(1, ai);
  expect(asked).toEqual([]);
  await setting("summaries", true);
  await run(2, ai);
  expect(asked).toHaveLength(3);
});

test("the pages go without summaries while their switch is off", async () => {
  await run(1, models(OUTAGE).ai);
  await setting("summaries", false);
  expect(await shown(2)).toEqual([]);
  await setting("summaries", true);
  expect(await shown(3)).toEqual([["acme", OUTAGE]]);
});
