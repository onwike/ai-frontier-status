import { describe, expect, test } from "vitest";
import type { Named, Posture, Reach } from "../../src/domain/posture.ts";
import type { State, Trouble } from "../../src/domain/state.ts";
import {
  factsOf,
  headline,
  issueCount,
  overview,
  providerStatus,
  riskLine,
  runsOn,
  type Subject,
} from "../../src/pages/sentences.ts";

const NAMES = [
  "OpenAI",
  "Anthropic",
  "Google Gemini",
  "SpaceXSI",
  "DeepSeek",
  "Cohere",
  "Perplexity",
  "Meta",
  "Provider I",
  "Provider J",
  "Provider K",
  "Provider L",
];
const providers = (...states: State[]): Subject[] =>
  states.map((state, index) => ({
    name: NAMES[index] ?? "",
    state,
    ageMinutes: state === "Unknown" ? 22 : null,
  }));
const repeated = <T extends State>(count: number, state: T): T[] =>
  Array.from({ length: count }, () => state);
const whole = ({ lead, marked }: { lead: string; marked: string }) => `${lead} ${marked}`;
/** Cloudflare in one state, and the providers that its trouble reaches in theirs. */
const spread = (state: Trouble, ...reached: Trouble[]): Reach => ({
  platform: { id: "cloudflare", name: "Cloudflare", state },
  providers: reached.map((own, index) => {
    const name = NAMES[index] ?? "";
    return { id: name, name, state: own };
  }),
});

describe("the headline", () => {
  test.each<[string, State[]]>([
    ["One provider reports normal operation.", ["Operational"]],
    ["Both providers report normal operation.", repeated(2, "Operational")],
    ["All eight providers report normal operation.", repeated(8, "Operational")],
    ["All nine providers report normal operation.", repeated(9, "Operational")],
    ["All 10 providers report normal operation.", repeated(10, "Operational")],
    ["All 12 providers report normal operation.", repeated(12, "Operational")],
    ["One of eight providers reports normal operation.", ["Operational", ...repeated(7, "Down")]],
    ["11 of 12 providers report normal operation.", [...repeated(11, "Operational"), "Degraded"]],
    ["Nine of 10 providers report normal operation.", [...repeated(9, "Operational"), "Unknown"]],
    ["No provider reports normal operation.", ["Down"]],
    ["No provider reports normal operation.", repeated(12, "Unknown")],
  ])("%s", (expected, states) => {
    expect(whole(headline(providers(...states), null))).toBe(expected);
  });

  test.each([
    [
      "Cloudflare and one provider that depends on it report degraded performance.",
      spread("Degraded", "Degraded"),
    ],
    [
      "Cloudflare and two providers that depend on it report degraded performance.",
      spread("Degraded", "Degraded", "Degraded"),
    ],
    [
      "Cloudflare and three providers that depend on it report degraded performance.",
      spread("Degraded", ...repeated(3, "Degraded")),
    ],
    [
      "Cloudflare reports degraded performance, and one provider that depends on it reports an outage.",
      spread("Degraded", "Down"),
    ],
    [
      "Cloudflare reports degraded performance, and two providers that depend on it report outages.",
      spread("Degraded", "Down", "Down"),
    ],
    [
      "Cloudflare reports degraded performance, and three providers that depend on it report outages.",
      spread("Degraded", ...repeated(3, "Down")),
    ],
    [
      "Cloudflare reports degraded performance, and two providers that depend on it report degraded performance or an outage.",
      spread("Degraded", "Down", "Degraded"),
    ],
    [
      "Cloudflare reports degraded performance, and three providers that depend on it report degraded performance or an outage.",
      spread("Degraded", "Degraded", "Down", "Degraded"),
    ],
    ["Cloudflare and one provider that depends on it report outages.", spread("Down", "Down")],
    [
      "Cloudflare and two providers that depend on it report outages.",
      spread("Down", "Down", "Down"),
    ],
    [
      "Cloudflare and three providers that depend on it report outages.",
      spread("Down", ...repeated(3, "Down")),
    ],
    [
      "Cloudflare reports an outage, and one provider that depends on it reports degraded performance.",
      spread("Down", "Degraded"),
    ],
    [
      "Cloudflare reports an outage, and two providers that depend on it report degraded performance.",
      spread("Down", "Degraded", "Degraded"),
    ],
    [
      "Cloudflare reports an outage, and three providers that depend on it report degraded performance.",
      spread("Down", ...repeated(3, "Degraded")),
    ],
    [
      "Cloudflare reports an outage, and 10 providers that depend on it report degraded performance.",
      spread("Down", ...repeated(10, "Degraded")),
    ],
    [
      "Cloudflare reports an outage, and two providers that depend on it report degraded performance or an outage.",
      spread("Down", "Degraded", "Down"),
    ],
    [
      "Cloudflare reports an outage, and three providers that depend on it report degraded performance or an outage.",
      spread("Down", "Down", "Down", "Degraded"),
    ],
  ])("names the platform behind it: %s", (expected, reach) => {
    expect(whole(headline(providers("Degraded", "Operational"), reach))).toBe(expected);
  });

  test("marks the part that names the status", () => {
    expect(headline(providers("Operational", "Degraded"), null)).toEqual({
      lead: "One of two",
      marked: "providers reports normal operation.",
    });
    expect(headline(providers("Degraded"), spread("Degraded", "Down", "Degraded"))).toEqual({
      lead: "Cloudflare reports degraded performance, and two providers",
      marked: "that depend on it report degraded performance or an outage.",
    });
  });
});

describe("the overview", () => {
  const told = (items: readonly Subject[]) =>
    overview(items)
      .map(({ text }) => text)
      .join(" ");

  test.each<[string, State[]]>([
    ["OpenAI and Anthropic report normal operation.", repeated(2, "Operational")],
    [
      "OpenAI reports degraded performance. Anthropic and Google Gemini report normal operation.",
      ["Degraded", "Operational", "Operational"],
    ],
    [
      "OpenAI and Anthropic report outages. Google Gemini reports degraded performance.",
      ["Down", "Down", "Degraded"],
    ],
    ["OpenAI reports an outage.", ["Down"]],
    [
      "OpenAI’s latest reading is 22 minutes old. Google Gemini’s latest reading is 22 minutes old. Anthropic reports normal operation.",
      ["Unknown", "Operational", "Unknown"],
    ],
  ])("%s", (expected, states) => {
    expect(told(providers(...states))).toBe(expected);
  });

  test("says which state each sentence is about, the worst one first", () => {
    const states = overview(providers("Operational", "Unknown", "Degraded", "Down"));
    expect(states.map(({ state }) => state)).toEqual([
      "Down",
      "Degraded",
      "Unknown",
      "Operational",
    ]);
  });

  test("has nothing to say about a provider that nobody has read yet", () => {
    const unread = providers("Unknown").map((provider) => ({ ...provider, ageMinutes: null }));
    expect(overview(unread)).toEqual([]);
  });

  test("names every provider once, whatever the mix", () => {
    const states: State[] = ["Operational", "Unknown", "Degraded", "Down"];
    for (const count of [1, 2, 9, 10, 12]) {
      for (let seed = 1; seed < 64; seed += 1) {
        const mix = Array.from(
          { length: count },
          (_, index) => states[(seed >> ((index % 3) * 2)) & 3] ?? "Down",
        );
        const text = told(providers(...mix));
        const named = NAMES.slice(0, count).map((name) => text.split(name).length - 1);
        expect(named).toEqual(named.map(() => 1));
        expect(text).not.toMatch(/\.\.|, \.|^ | $| {2}/);
      }
    }
  });
});

describe("the number of issues", () => {
  test.each<[string, State[]]>([
    ["No provider reports an issue.", repeated(8, "Operational")],
    ["One provider reports an issue.", ["Down", "Operational"]],
    ["Three providers report issues.", ["Down", "Degraded", "Degraded", "Operational"]],
    [
      "One provider reports an issue. Two providers have no reading from the last 15 minutes.",
      ["Unknown", "Degraded", "Unknown"],
    ],
    [
      "No provider reports an issue. One provider has no reading from the last 15 minutes.",
      ["Unknown", "Operational"],
    ],
  ])("%s", (expected, states) => {
    expect(issueCount(states)).toBe(expected);
  });
});

describe("the status by components", () => {
  const components = (...states: State[]): Subject[] =>
    states.map((state, index) => ({
      name: ["ChatGPT", "API", "dots", "Login"][index] ?? `Component ${String(index)}`,
      state,
      ageMinutes: state === "Unknown" ? 22 : null,
    }));

  test.each<[string, State[]]>([
    [
      "ChatGPT reports degraded performance. Three of four components report normal operation.",
      ["Degraded", "Operational", "Operational", "Operational"],
    ],
    ["ChatGPT is down.", ["Down"]],
    ["ChatGPT reports normal operation.", ["Operational"]],
    ["ChatGPT and API report normal operation.", ["Operational", "Operational"]],
    ["All four components report normal operation.", repeated(4, "Operational")],
    ["All 29 components report normal operation.", repeated(29, "Operational")],
    [
      "ChatGPT and API are down. dots reports degraded performance. One of four components reports normal operation.",
      ["Down", "Down", "Degraded", "Operational"],
    ],
    [
      "ChatGPT, API and dots are down. One of four components reports normal operation.",
      [...repeated(3, "Down"), "Operational"],
    ],
    [
      "Four of five components are down. One of five components reports normal operation.",
      [...repeated(4, "Down"), "Operational"],
    ],
    [
      "14 of 29 components report degraded performance. 15 of 29 components report normal operation.",
      [...repeated(14, "Degraded"), ...repeated(15, "Operational")],
    ],
    ["All four components report degraded performance.", repeated(4, "Degraded")],
    ["All four components are down.", [...repeated(4, "Down"), "Not listed"]],
    [
      "API reports degraded performance. dots’s latest reading is 22 minutes old. One of three components reports normal operation.",
      ["Operational", "Degraded", "Unknown"],
    ],
    ["The latest reading is 22 minutes old.", ["Unknown", "Unknown"]],
    [
      "API reports degraded performance. One of two components reports normal operation.",
      ["Not listed", "Degraded", "Operational"],
    ],
    ["API reports normal operation.", ["Not listed", "Operational"]],
  ])("%s", (expected, states) => {
    expect(providerStatus("Unknown", components(...states))).toBe(expected);
  });

  test.each<[string, State, State]>([
    ["Login is down. One of three components reports normal operation.", "Down", "Down"],
    ["Login is down. One of three components reports normal operation.", "Degraded", "Down"],
    ["Login is down. Two of three components report normal operation.", "Down", "Operational"],
  ])("two components called Login: %s", (expected, first, second) => {
    const both = components(first, second).map((component) => ({ ...component, name: "Login" }));
    expect(providerStatus("Down", [...components("Operational"), ...both])).toBe(expected);
  });

  test.each([
    [119, "The latest reading is 119 minutes old."],
    [120, "The latest reading is 2 h old."],
    [200, "The latest reading is 3 h 20 min old."],
    [10_080, "The latest reading is 7 d old."],
  ])("after %i minutes: %s", (ageMinutes, expected) => {
    const [quiet] = components("Unknown").map((component) => ({ ...component, ageMinutes }));
    expect(providerStatus("Unknown", quiet ? [quiet] : [])).toBe(expected);
  });

  test.each<[string, State[], State[]]>([
    [
      "Login is down. Four of six components report degraded performance.",
      ["Down", "Degraded"],
      repeated(3, "Degraded"),
    ],
    [
      "Four of six components are down. Login reports degraded performance.",
      ["Down", "Degraded"],
      repeated(3, "Down"),
    ],
    ["Four of five components are down.", ["Down", "Down"], repeated(2, "Down")],
  ])("two components called Login beside others in trouble: %s", (expected, logins, others) => {
    const both = components(...logins).map((component) => ({ ...component, name: "Login" }));
    const [last] = components("Operational");
    const all = [...both, ...components(...others), ...(last ? [last] : [])];
    expect(providerStatus("Down", all)).toContain(expected);
  });

  test("counts the newest of several old readings", () => {
    const [first, second] = components("Unknown", "Unknown").map((component, index) => ({
      ...component,
      ageMinutes: index === 0 ? 1_500 : 1_440,
    }));
    expect(
      providerStatus(
        "Unknown",
        [first, second].flatMap((component) => component ?? []),
      ),
    ).toBe("The latest reading is 1 d old.");
  });

  test("is the state alone without a listed component or a reading", () => {
    const unread = components("Unknown").map((component) => ({ ...component, ageMinutes: null }));
    expect(providerStatus("Unknown", unread)).toBe("Unknown");
    expect(providerStatus("Unknown", [])).toBe("Unknown");
    expect(providerStatus("Not listed", components("Not listed"))).toBe("Not listed");
  });
});

describe("the facts of a summary", () => {
  const posture = (
    kind: Posture["kind"],
    states: State[],
    platforms: Posture["platforms"] = [],
  ): Posture => ({
    kind,
    items: states.map((state, index) => ({ name: `Part ${String(index + 1)}`, state })),
    platforms,
  });
  const upstream: Named[] = [
    { name: "AWS", state: "Degraded" },
    { name: "Azure", state: "Down" },
  ];
  const login: Named = { name: "Login", state: "Down" };

  test.each<[string, Posture, string[]]>([
    ["all is normal", posture("provider", ["Operational", "Operational"]), []],
    ["one state alone", posture("provider", ["Down"]), ["Part 1 reports an outage."]],
    [
      "two states and the rest",
      posture("provider", ["Degraded", "Down", "Down", "Operational", "Operational"]),
      [
        "Part 2 and Part 3 report outages.",
        "Part 1 reports degraded performance.",
        "All other providers report normal operation.",
      ],
    ],
    [
      "each provider by name",
      posture("provider", [...repeated(4, "Degraded"), "Operational"]),
      [
        "Part 1, Part 2, Part 3 and Part 4 report degraded performance.",
        "The other provider reports normal operation.",
      ],
    ],
    [
      "platforms beside the providers",
      posture("provider", ["Degraded", "Operational"], upstream),
      [
        "Part 1 reports degraded performance.",
        "Azure reports an outage.",
        "AWS reports degraded performance.",
        "The other provider reports normal operation.",
      ],
    ],
    [
      "platforms alone",
      posture("provider", ["Operational", "Operational"], upstream),
      ["Azure reports an outage.", "AWS reports degraded performance."],
    ],
    [
      "as many components as fit by name",
      posture("component", [...repeated(3, "Down"), "Degraded", "Operational"]),
      [
        "Part 1, Part 2 and Part 3 are down.",
        "Part 4 reports degraded performance.",
        "The other component reports normal operation.",
      ],
    ],
    [
      "more components than fit by name",
      posture("component", [...repeated(4, "Down"), "Operational", "Operational"]),
      ["Four of six components are down.", "All other components report normal operation."],
    ],
    [
      "components that share a name",
      { ...posture("component", []), items: [login, login, { name: "API", state: "Operational" }] },
      ["Two of three components are down.", "The other component reports normal operation."],
    ],
    [
      "components that share a name in two states",
      {
        ...posture("component", []),
        items: [login, { ...login, state: "Degraded" }, { name: "API", state: "Operational" }],
      },
      [
        "One of three components is down.",
        "One of three components reports degraded performance.",
        "The other component reports normal operation.",
      ],
    ],
  ])("%s", (_, given, expected) => {
    expect(factsOf(given)).toEqual(expected);
  });
});

describe("the products at risk", () => {
  test.each<[string, string[], Named[]]>([
    ["", [], []],
    [
      "claude.ai and Claude Code are at risk while Cloudflare reports degraded performance.",
      ["claude.ai", "Claude Code"],
      [{ name: "Cloudflare", state: "Degraded" }],
    ],
    [
      "API and dots are at risk while Cloudflare and ChatGPT report degraded performance.",
      ["API", "dots"],
      [
        { name: "Cloudflare", state: "Degraded" },
        { name: "ChatGPT", state: "Degraded" },
      ],
    ],
    [
      "dots is at risk while Azure reports degraded performance and ChatGPT reports an outage.",
      ["dots"],
      [
        { name: "ChatGPT", state: "Down" },
        { name: "Azure", state: "Degraded" },
      ],
    ],
  ])("%s", (expected, products, causes) => {
    expect(riskLine(products, causes)).toBe(expected);
  });
});

describe("what something runs on", () => {
  const host = (name: string) => ({ name, purpose: null });

  test.each([
    ["", []],
    ["Runs on Google Cloud.", [host("Google Cloud")]],
    [
      "Runs on Azure and Cloudflare and uses WorkOS for directory sync.",
      [host("Azure"), { name: "WorkOS", purpose: "directory sync" }, host("Cloudflare")],
    ],
    ["Uses WorkOS for single sign-on.", [{ name: "WorkOS", purpose: "single sign-on" }]],
  ])("%s", (expected, platforms) => {
    expect(runsOn(platforms)).toBe(expected);
  });
});
