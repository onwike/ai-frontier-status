import { describe, expect, test } from "vitest";
import {
  boardPosture,
  plainSummary,
  providerPosture,
  type Posture,
  type Rated,
} from "../../src/domain/posture.ts";
import type { State } from "../../src/domain/state.ts";
import { objection } from "../../src/domain/summary-check.ts";
import { SEED_CATALOG } from "../../src/seed-catalog.ts";

const board = (...states: Rated[]): Posture => ({
  kind: "provider",
  items: states.map((state, index) => ({ name: `Provider ${"ABCDEFGHIJKL"[index] ?? ""}`, state })),
  platforms: [],
});
const repeated = (count: number, state: Rated): Rated[] =>
  Array.from({ length: count }, () => state);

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

  test("a provider's own posture holds its products", () => {
    const [openai] = SEED_CATALOG.providers;
    if (!openai) throw new Error("The catalog is empty.");
    const states = new Map([...allUp, ["openai/dots", "Not listed"]] as const);
    expect(providerPosture(SEED_CATALOG, openai, states)).toEqual({
      kind: "product",
      items: [
        { name: "ChatGPT", state: "Operational" },
        { name: "API", state: "Operational" },
      ],
      platforms: [],
    });
  });
});

describe("the plain summary", () => {
  test.each<[string, Posture]>([
    ["Provider A reports normal operation.", board("Operational")],
    ["All two providers report normal operation.", board(...repeated(2, "Operational"))],
    ["All nine providers report normal operation.", board(...repeated(9, "Operational"))],
    ["All 10 providers report normal operation.", board(...repeated(10, "Operational"))],
    ["All 12 providers report normal operation.", board(...repeated(12, "Operational"))],
    ["Provider A reports an outage.", board("Down")],
    [
      "Provider A and Provider B report outages and Provider C reports degraded performance. Provider D reports normal operation.",
      board("Down", "Down", "Degraded", "Operational"),
    ],
    [
      "The status of Provider A and Provider B is Unknown. Provider C and Provider D report normal operation.",
      board("Unknown", "Unknown", "Operational", "Operational"),
    ],
    [
      "Provider A is down. Two of three products report normal operation.",
      { ...board("Down", "Operational", "Operational"), kind: "product" },
    ],
  ])("%s", (expected, posture) => {
    expect(plainSummary(posture)).toBe(expected);
  });

  test("keeps a name as its owner writes it", () => {
    const items = [{ name: "dots", state: "Down" as const }];
    expect(plainSummary({ kind: "product", items, platforms: [] })).toBe("dots is down.");
  });

  test("passes the check for every mix of states", () => {
    const states: Rated[] = ["Operational", "Unknown", "Degraded", "Down"];
    for (const count of [1, 2, 9, 10, 12]) {
      for (let seed = 0; seed < 64; seed += 1) {
        const mix = Array.from(
          { length: count },
          (_, index) => states[(seed >> ((index % 3) * 2)) & 3],
        );
        for (const kind of ["provider", "product"] as const) {
          const posture = { ...board(...mix.map((state) => state ?? "Down")), kind };
          expect([plainSummary(posture), objection(plainSummary(posture), posture)]).toEqual([
            plainSummary(posture),
            null,
          ]);
        }
      }
    }
  });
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
