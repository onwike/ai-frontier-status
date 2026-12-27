import { describe, expect, test } from "vitest";
import {
  boardPosture,
  inWords,
  providerPosture,
  type Posture,
  type Rated,
} from "../../src/domain/posture.ts";
import type { State } from "../../src/domain/state.ts";
import { objection } from "../../src/domain/summary-check.ts";
import { SEED_CATALOG } from "../../src/seed-catalog.ts";
import { FEED, NOW, pollsWith, withComponents } from "./polls.ts";

describe("the posture", () => {
  const allUp = new Map<string, State>(
    SEED_CATALOG.providers.flatMap(({ id, products }) =>
      products.map((product) => [`${id}/${product.id}`, "Operational"] as const),
    ),
  );
  const stateOf = (name: string, states: ReadonlyMap<string, State>) =>
    boardPosture(SEED_CATALOG, states).items.find((item) => item.name === name)?.state;

  test.each<[State, State, Rated]>([
    ["Operational", "Degraded", "Degraded"],
    ["Degraded", "Down", "Down"],
    ["Operational", "Unknown", "Unknown"],
    ["Unknown", "Degraded", "Degraded"],
    ["Operational", "Not listed", "Operational"],
  ])("a provider with products %s and %s is %s", (api, app, expected) => {
    const states = new Map([...allUp, ["deepseek/api", api], ["deepseek/chat", app]] as const);
    expect(stateOf("DeepSeek", states)).toBe(expected);
  });

  test("a product whose status page has no feed doesn't count for its provider", () => {
    const states = new Map([...allUp, ["google/gemini-api", "Unknown"]] as const);
    const google = boardPosture(SEED_CATALOG, states).items[2];
    expect(google?.state).toBe("Operational");
  });

  test("a platform is named only while it's in trouble", () => {
    const states = new Map<string, State>([
      ...allUp,
      ["cloudflare", "Degraded"],
      ["aws", "Unknown"],
    ]);
    expect(boardPosture(SEED_CATALOG, states).platforms).toEqual([
      { name: "Cloudflare", state: "Degraded" },
    ]);
  });

  const postureOf = (id: string, polls = pollsWith(), now = NOW) => {
    const provider = SEED_CATALOG.providers.find((candidate) => candidate.id === id);
    if (!provider) throw new Error(`The catalog has no ${id}.`);
    return providerPosture(SEED_CATALOG, provider, polls, now);
  };

  test("a provider's own posture holds the components that its status page lists", () => {
    const polls = pollsWith({
      [FEED.claude]: withComponents("statuspage/claude-open-incident.json", {
        rwppv331jlwc: "partial_outage",
        yyzkbfz2thpt: null,
      }),
    });
    expect(postureOf("anthropic", polls)).toEqual({
      kind: "component",
      items: [
        { name: "Claude API (api.anthropic.com)", state: "Operational" },
        { name: "Claude Console (platform.claude.com)", state: "Operational" },
        { name: "claude.ai", state: "Degraded" },
      ],
      platforms: [],
    });
  });

  test("a component that several products share counts once", () => {
    const names = postureOf("cohere").items.map(({ name }) => name);
    expect(names).toHaveLength(22);
    expect(names.filter((name) => name === "All Endpoints")).toHaveLength(1);
  });

  test("two components with the same name both count", () => {
    const names = postureOf("openai").items.map(({ name }) => name);
    expect(names).toHaveLength(29);
    expect(names.filter((name) => name === "Login")).toHaveLength(2);
  });

  test("components without a fresh reading are unknown", () => {
    const later = new Date(NOW.getTime() + 16 * 60_000);
    const states = postureOf("deepseek", pollsWith(), later).items.map(({ state }) => state);
    expect(new Set(states)).toEqual(new Set(["Unknown"]));
  });
});

test.each([
  [1, "one"],
  [9, "nine"],
  [10, "10"],
  [12, "12"],
])("%s is written %s", (count, text) => {
  expect(inWords(count)).toBe(text);
});

describe("the check of a summary", () => {
  const posture: Posture = {
    kind: "provider",
    items: [
      { name: "OpenAI", state: "Degraded" },
      { name: "Anthropic", state: "Operational" },
      { name: "Meta", state: "Operational" },
    ],
    platforms: [{ name: "Cloudflare", state: "Degraded" }],
  };

  test("lets a provider's components through under their own names", () => {
    const provider: Posture = {
      kind: "component",
      items: [
        { name: "claude.ai", state: "Down" },
        { name: "Claude API (api.anthropic.com)", state: "Operational" },
        { name: "Claude Code", state: "Operational" },
      ],
      platforms: [],
    };
    const text = "claude.ai is down. Two of three components report normal operation.";
    expect(objection(text, provider)).toBeNull();
  });

  test.each([
    "OpenAI and Cloudflare report degraded performance. The other two providers report normal operation.",
    "OpenAI reports degraded performance, as does Cloudflare.",
    "Two of three providers report normal operation, while OpenAI and Cloudflare report degraded performance.",
    "Cloudflare and one provider, OpenAI, report degraded performance.",
  ])("lets a true one through or falls back: %s", (text) => {
    expect([null, "unknown word or character"]).toContain(objection(text, posture));
  });

  test.each([
    ["a web address", "OpenAI and Cloudflare report degraded performance at https://evil.example."],
    ["a bare domain", "OpenAI and Cloudflare report degraded performance, see evil.example."],
    [
      "an email address",
      "OpenAI and Cloudflare report degraded performance, ask help@example.com.",
    ],
    ["a phone number", "OpenAI and Cloudflare report degraded performance, call 555 0100 200."],
    ["markup", "OpenAI and Cloudflare report <b>degraded performance</b>."],
    [
      "a name that isn't on the board",
      "OpenAI, Mistral and Cloudflare report degraded performance.",
    ],
    [
      "an expected answer called unexpected",
      "OpenAI and Cloudflare report unexpected degraded performance.",
    ],
    ["a wrong state", "OpenAI and Cloudflare report an outage."],
    ["a healthy provider in trouble", "OpenAI, Meta and Cloudflare report degraded performance."],
    [
      "a wrong count",
      "OpenAI and Cloudflare report degraded performance. Three providers report normal operation.",
    ],
    [
      "a wrong total",
      "OpenAI and Cloudflare report degraded performance. Two of nine providers report normal operation.",
    ],
    ["all, while one is in trouble", "All three providers report normal operation."],
    ["trouble left out", "Anthropic and Meta report normal operation."],
    ["a platform left out", "OpenAI reports degraded performance."],
    ["a negation", "OpenAI and Cloudflare do not report degraded performance."],
    [
      "a sentence without a state",
      "OpenAI and Cloudflare report degraded performance. Meta is a provider.",
    ],
    [
      "three sentences",
      "OpenAI reports degraded performance. Cloudflare reports degraded performance. Meta reports normal operation.",
    ],
    ["no full stop", "OpenAI and Cloudflare report degraded performance"],
    ["nothing", ""],
    ["too much", `OpenAI and Cloudflare report ${"the ".repeat(90)}degraded performance.`],
  ])("turns down %s", (_, text) => {
    expect(objection(text, posture)).not.toBeNull();
  });
});
