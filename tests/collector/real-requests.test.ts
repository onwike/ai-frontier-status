import { beforeEach, describe, expect, test } from "vitest";
import type { GatherOptions } from "../../src/collector/gather.ts";
import { sendRealRequests, type ModelSecrets } from "../../src/collector/real-requests.ts";
import { SEED_CATALOG } from "../../src/seed-catalog.ts";
import openai from "../fixtures/answers/openai.json" with { type: "json" };
import { DB, rows, setting } from "./database.ts";
import { MODEL_KEYS, sampleAnswer } from "./model-apis.ts";

const NOON = new Date("2026-12-27T12:00:00Z");
const OPENAI: ModelSecrets = { OPENAI_API_KEY: "openai-key" };
/** The highest cost of a request to OpenAI's model: 1,000 tokens in and 256 out. */
const SET_ASIDE = 228_000;

type Answer = (init: RequestInit) => Response | Promise<Response>;

/** Sends the requests of a run. Each one gets the documentation's sample, or the given answer. */
async function send(
  secrets: ModelSecrets,
  {
    answer,
    scheduledAt = NOON,
    start = scheduledAt,
  }: { answer?: Answer; scheduledAt?: Date; start?: Date } = {},
) {
  const asked: { url: string; init: RequestInit }[] = [];
  let now = start;
  const options: GatherOptions = {
    now: () => now,
    timeoutMs: 50,
    fetch: async (url, init) => {
      asked.push({ url, init });
      now = new Date(start.getTime() + 640);
      return answer === undefined ? new Response(sampleAnswer(url)) : answer(init);
    },
  };
  await sendRealRequests(DB, secrets, scheduledAt, options);
  return asked;
}

const costs = () => rows("SELECT source, nanos, tokens FROM costs ORDER BY source");
const requests = () => rows("SELECT * FROM real_requests ORDER BY hour, provider");

beforeEach(async () => {
  await setting("real-requests", true);
  await setting("monthly-limit", 5);
});

test("every provider gets one short request in the form of its own API", async () => {
  const asked = await send(MODEL_KEYS);
  const sent = asked.map(({ url, init: { method, redirect, headers, body } }) => {
    const keyed = new Headers(headers);
    keyed.delete("user-agent");
    expect([method, redirect]).toEqual(["POST", "manual"]);
    return [url, Object.fromEntries(keyed), JSON.parse(body as string) as unknown];
  });
  const json = { "content-type": "application/json" };
  const bearer = (key: string) => ({ ...json, authorization: `Bearer ${key}` });
  const input = "Reply with the word hello.";
  const messages = [{ role: "user", content: input }];
  const response = (model: string, effort = "none") => ({
    model,
    input,
    reasoning: { effort },
    max_output_tokens: 256,
    store: false,
  });
  expect(sent).toEqual([
    ["https://api.openai.com/v1/responses", bearer("openai-key"), response("gpt-6-luna")],
    [
      "https://api.anthropic.com/v1/messages",
      { ...json, "x-api-key": "anthropic-key", "anthropic-version": "2026-10-21" },
      { model: "claude-haiku-5-5", messages, thinking: { type: "disabled" }, max_tokens: 256 },
    ],
    [
      "https://generativelanguage.googleapis.com/v1/interactions",
      { ...json, "x-goog-api-key": "google-key" },
      {
        model: "gemini-3.5-flash-lite",
        input,
        generation_config: { thinking_level: "minimal", max_output_tokens: 256 },
        store: false,
      },
    ],
    ["https://api.grok.com/v1/responses", bearer("spacexsi-key"), response("grok-4.3")],
    ["https://api.deepseek.com/responses", bearer("deepseek-key"), response("deepseek-flash")],
    [
      "https://api.cohere.com/v2/chat",
      bearer("cohere-key"),
      { model: "command-r7b-12-2024", messages, max_tokens: 256 },
    ],
    [
      "https://api.perplexity.ai/v1/agent",
      bearer("perplexity-key"),
      response("perplexity/hydra-1-flash"),
    ],
    ["https://api.meta.ai/v1/responses", bearer("meta-key"), response("muse-ember-1.1", "minimal")],
  ]);
});

test("the sample answers cost what they say, or else what their tokens cost, to the billionth of a dollar", async () => {
  await send(MODEL_KEYS);
  const expected = [
    ["anthropic", 461_000, 2_598],
    ["cohere", 62_887, 423],
    ["deepseek", 15_300, 18],
    ["google", 107_100, 49],
    ["meta", 61_880, 232],
    ["openai", 11_600, 52],
    ["perplexity", 4_520_000, 242],
    ["spacexsi", 337_500, 151],
  ].map(([source, nanos, tokens]) => ({ source, nanos, tokens }));
  expect(await costs()).toEqual(expected);
  expect(await rows("SELECT provider AS source, nanos, tokens FROM real_requests")).toEqual(
    expected,
  );
  expect(expected.map(({ source }) => source)).toEqual(
    SEED_CATALOG.providers.map(({ id }) => id).toSorted(),
  );
});

test("a provider without a key gets no request", async () => {
  expect(await send({})).toEqual([]);
  expect(await send({ ...OPENAI, META_API_KEY: "" })).toHaveLength(1);
  expect(await costs()).toEqual([{ source: "openai", nanos: 11_600, tokens: 52 }]);
});

test("a request and its highest cost are on record before it goes out", async () => {
  const answer = async () => {
    expect(await costs()).toEqual([{ source: "openai", nanos: SET_ASIDE, tokens: 0 }]);
    expect(await requests()).toEqual([
      {
        provider: "openai",
        hour: "2026-12-27T12:00:00.000Z",
        model: "gpt-6-luna",
        sent_at: "2026-12-27T12:00:00.000Z",
        answered: null,
        answered_ms: null,
        tokens: null,
        nanos: null,
        problem: null,
      },
    ]);
    return new Response(JSON.stringify(openai));
  };
  await send(OPENAI, { answer });
  expect(await requests()).toMatchObject([
    { answered: 1, answered_ms: 640, tokens: 52, nanos: 11_600, problem: null },
  ]);
});

test("a provider gets one request an hour, however many runs there are", async () => {
  const sendAt = (minute: number) =>
    send(OPENAI, { scheduledAt: new Date(NOON.getTime() + minute * 60_000) });
  const runs = await Promise.all([9, 9, 34].map(sendAt));
  expect(runs.flat()).toHaveLength(1);
  expect(await sendAt(59)).toHaveLength(0);
  expect(await costs()).toEqual([{ source: "openai", nanos: 11_600, tokens: 52 }]);
  expect(await sendAt(60)).toHaveLength(1);
  expect(await rows("SELECT hour FROM real_requests")).toEqual([
    { hour: "2026-12-27T12:00:00.000Z" },
    { hour: "2026-12-27T13:00:00.000Z" },
  ]);
});

test("a request costs the day (UTC) on which it goes out, and belongs to the hour of its run", async () => {
  // Six requests go out at once, and the other two after the first answer, which comes past midnight.
  await send(MODEL_KEYS, { scheduledAt: new Date("2026-12-31T23:59:59.500Z") });
  expect(await rows("SELECT day, count(*) AS requests FROM costs GROUP BY day")).toEqual([
    { day: "2026-12-31", requests: 6 },
    { day: "2027-01-01", requests: 2 },
  ]);
  expect(await rows("SELECT DISTINCT hour FROM real_requests")).toEqual([
    { hour: "2026-12-31T23:00:00.000Z" },
  ]);
});

test("the fee for a request that breaks the rules of SpaceXSI stays within the limit", async () => {
  await setting("monthly-limit", 0.12);
  const refuse = () => new Response("{}", { status: 403 });
  for (const sent of [1, 1, 0, 0]) {
    const scheduledAt = new Date(NOON.getTime() + (await requests()).length * 3_600_000);
    const asked = await send({ XAI_API_KEY: "key" }, { answer: refuse, scheduledAt });
    expect(asked).toHaveLength(sent);
  }
  expect(await costs()).toEqual([{ source: "spacexsi", nanos: 100_000_000, tokens: 0 }]);
});

describe("What comes back", () => {
  const answered = (changes: object) => () =>
    new Response(JSON.stringify({ ...openai, ...changes }));

  test.each<[string, Answer, object]>([
    [
      "an answer for which the model wrote nothing is none",
      answered({ output: [], usage: { input_tokens: 36, total_tokens: 36 } }),
      { answered: 0, answered_ms: 640, tokens: 36, nanos: 3_600, problem: "no text" },
    ],
    [
      "an answer that ends before its text says nothing on the model",
      answered({
        status: "incomplete",
        incomplete_details: { reason: "max_output_tokens" },
        output: [{ type: "reasoning", summary: [] }],
        usage: { input_tokens: 36, output_tokens: 256, total_tokens: 292 },
      }),
      { answered: null, answered_ms: 640, tokens: 292, nanos: 131_600, problem: "no text" },
    ],
    [
      "an answer without a count costs all that was set aside",
      answered({ usage: null }),
      { answered: 1, answered_ms: 640, tokens: null, nanos: SET_ASIDE, problem: null },
    ],
    [
      "a request that the provider turns down says nothing on its model",
      () => new Response("{}", { status: 401 }),
      { answered: null, answered_ms: null, nanos: SET_ASIDE, problem: "refused: HTTP 401" },
    ],
    [
      "an error of the provider is no answer",
      () => new Response("{}", { status: 503 }),
      { answered: 0, answered_ms: null, nanos: SET_ASIDE, problem: "refused: HTTP 503" },
    ],
    [
      "an answer in another shape says nothing on the model",
      () => new Response("{}"),
      { answered: null, nanos: SET_ASIDE, problem: "malformed: output isn't a list." },
    ],
    [
      "an answer that takes too long is none",
      ({ signal }) =>
        new Promise((_, reject) => {
          signal?.addEventListener("abort", () => {
            reject(signal.reason as Error);
          });
        }),
      { answered: 0, nanos: SET_ASIDE, problem: "timeout: 50 ms" },
    ],
    [
      "a connection that fails brings no answer",
      () => Promise.reject(new TypeError("no route")),
      { answered: 0, nanos: SET_ASIDE, problem: "unreachable: The connection failed." },
    ],
  ])("%s", async (_, answer, expected) => {
    await send(OPENAI, { answer });
    expect(await requests()).toMatchObject([expected]);
    const [request] = (await requests()) as { nanos: number; tokens: number | null }[];
    expect(await costs()).toEqual([
      { source: "openai", nanos: request?.nanos, tokens: request?.tokens ?? 0 },
    ]);
  });
});
