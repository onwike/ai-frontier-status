import { describe, expect, test } from "vitest";
import type { Named, Posture, Rated, Reach } from "../../src/domain/posture.ts";
import type { State } from "../../src/domain/state.ts";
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
const providers = (...states: Rated[]): Subject[] =>
  states.map((state, index) => ({
    name: NAMES[index] ?? "",
    state,
    ageMinutes: state === "Unknown" ? null : 1,
  }));
const repeated = (count: number, state: Rated): Rated[] =>
  Array.from({ length: count }, () => state);
const whole = ({ lead, marked }: { lead: string; marked: string }) => `${lead} ${marked}`;
const spread = (state: "Degraded" | "Down", count: number): Reach => ({
  platform: { id: "cloudflare", name: "Cloudflare", state },
  providers: NAMES.slice(0, count).map((name) => ({ id: name, name, state: "Degraded" })),
});

describe("the headline", () => {
  test.each<[string, Rated[]]>([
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
      "Cloudflare and three providers that depend on it report degraded performance.",
      spread("Degraded", 3),
    ],
    [
      "Cloudflare and one provider that depends on it report degraded performance.",
      spread("Degraded", 1),
    ],
    [
      "Cloudflare reports an outage, and 10 providers that depend on it report degraded performance.",
      spread("Down", 10),
    ],
  ])("names the platform behind it: %s", (expected, reach) => {
    expect(whole(headline(providers("Degraded", "Operational"), reach))).toBe(expected);
  });

  test("marks the part that names the status", () => {
    expect(headline(providers("Operational", "Degraded"), null)).toEqual({
      lead: "One of two",
      marked: "providers reports normal operation.",
    });
    expect(headline(providers("Degraded"), spread("Degraded", 3)).marked).toBe(
      "that depend on it report degraded performance.",
    );
  });
});

describe("the overview", () => {
  test.each<[string, Rated[]]>([
    ["", repeated(8, "Operational")],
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
      "OpenAI and Anthropic have no reading from the last 15 minutes. Google Gemini reports normal operation.",
      ["Unknown", "Unknown", "Operational"],
    ],
    ["OpenAI has no reading from the last 15 minutes.", ["Unknown"]],
  ])("%s", (expected, states) => {
    expect(overview(providers(...states), [])).toBe(expected);
  });

  test("gives the age of the one reading that is too old", () => {
    const [openai, deepseek] = [
      { name: "OpenAI", state: "Operational" as const, ageMinutes: 1 },
      { name: "DeepSeek", state: "Unknown" as const, ageMinutes: 22 },
    ];
    expect(overview([openai, deepseek], [])).toBe(
      "DeepSeek’s latest reading is 22 minutes old. OpenAI reports normal operation.",
    );
    expect(overview([openai, { ...deepseek, ageMinutes: 200 }], [])).toBe(
      "DeepSeek’s latest reading is 3 h 20 min old. OpenAI reports normal operation.",
    );
  });

  test("names the platforms that the headline leaves out", () => {
    const [azure, aws] = [
      { name: "Azure", state: "Degraded" as const },
      { name: "AWS", state: "Down" as const },
    ];
    expect(overview(providers("Operational", "Operational"), [azure])).toBe(
      "Azure reports degraded performance.",
    );
    expect(overview(providers("Degraded", "Operational"), [azure, aws])).toBe(
      "OpenAI reports degraded performance. AWS reports an outage. Azure reports degraded performance. Anthropic reports normal operation.",
    );
  });

  test("names every provider once, whatever the mix", () => {
    const states: Rated[] = ["Operational", "Unknown", "Degraded", "Down"];
    for (const count of [1, 2, 9, 10, 12]) {
      for (let seed = 1; seed < 64; seed += 1) {
        const mix = Array.from(
          { length: count },
          (_, index) => states[(seed >> ((index % 3) * 2)) & 3] ?? "Down",
        );
        const text = overview(providers(...mix), []);
        const named = NAMES.slice(0, count).map((name) => text.split(name).length - 1);
        const quiet = mix.every((state) => state === "Operational");
        expect(named).toEqual(named.map(() => (quiet ? 0 : 1)));
        expect(text).not.toMatch(/\.\.|, \.|^ | $| {2}/);
      }
    }
  });
});

describe("the number of issues", () => {
  test.each<[string, Rated[]]>([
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
  const components = (...states: State[]) =>
    states.map((state, index) => ({
      name: ["ChatGPT", "API", "dots", "Login"][index] ?? `Component ${String(index)}`,
      state,
    }));
  const reading = (state: State, ageMinutes: number | null = 1) => ({ state, ageMinutes });

  test.each<[string, State, State[]]>([
    [
      "ChatGPT reports degraded performance. Three of four components report normal operation.",
      "Degraded",
      ["Degraded", "Operational", "Operational", "Operational"],
    ],
    ["ChatGPT is down.", "Down", ["Down"]],
    ["ChatGPT reports normal operation.", "Operational", ["Operational"]],
    ["All four components report normal operation.", "Operational", repeated(4, "Operational")],
    ["All 29 components report normal operation.", "Operational", repeated(29, "Operational")],
    [
      "ChatGPT and API are down. dots reports degraded performance. One of four components reports normal operation.",
      "Down",
      ["Down", "Down", "Degraded", "Operational"],
    ],
    [
      "14 of 29 components report degraded performance. 15 of 29 components report normal operation.",
      "Degraded",
      [...repeated(14, "Degraded"), ...repeated(15, "Operational")],
    ],
    [
      "Four of five components are down. One of five components reports normal operation.",
      "Down",
      [...repeated(4, "Down"), "Operational"],
    ],
    [
      "API reports degraded performance. dots has no reading from the last 15 minutes. One of three components reports normal operation.",
      "Degraded",
      ["Operational", "Degraded", "Unknown"],
    ],
    [
      "ChatGPT has no reading from the last 15 minutes. One of two components reports normal operation.",
      "Unknown",
      ["Unknown", "Operational"],
    ],
    ["All 14 components report degraded performance.", "Degraded", repeated(14, "Degraded")],
    ["All 29 components are down.", "Down", repeated(29, "Down")],
    ["Both components report normal operation.", "Operational", repeated(2, "Operational")],
    [
      "API reports degraded performance. One of two components reports normal operation.",
      "Degraded",
      ["Not listed", "Degraded", "Operational"],
    ],
    ["API reports normal operation.", "Operational", ["Not listed", "Operational"]],
    ["Not listed", "Not listed", ["Not listed"]],
    ["Not listed", "Not listed", []],
  ])("%s", (expected, state, states) => {
    expect(providerStatus(reading(state), components(...states))).toBe(expected);
  });

  test.each<[string, State, State]>([
    [
      "Two of three components are down. One of three components reports normal operation.",
      "Down",
      "Down",
    ],
    [
      "One of three components is down. One of three components reports degraded performance. One of three components reports normal operation.",
      "Down",
      "Degraded",
    ],
    [
      "One of three components reports degraded performance. One of three components has no reading from the last 15 minutes. One of three components reports normal operation.",
      "Degraded",
      "Unknown",
    ],
    ["Login is down. Two of three components report normal operation.", "Down", "Operational"],
  ])("two components called Login: %s", (expected, first, second) => {
    const both = [first, second].map((state) => ({ name: "Login", state }));
    expect(providerStatus(reading(first), [...components("Operational"), ...both])).toBe(expected);
  });

  test("gives the age of a reading that is too old", () => {
    const unknown = components("Unknown", "Unknown");
    const aged = (minutes: number) => providerStatus(reading("Unknown", minutes), unknown);
    expect(aged(22)).toBe("The latest reading is 22 minutes old.");
    expect(aged(119)).toBe("The latest reading is 119 minutes old.");
    expect(aged(120)).toBe("The latest reading is 2 h old.");
    expect(providerStatus(reading("Unknown", null), unknown)).toBe(
      "No reading from the last 15 minutes.",
    );
  });

  test("has no reading where no status page has any component", () => {
    expect(providerStatus(reading("Unknown", null), [])).toBe(
      "No reading from the last 15 minutes.",
    );
  });
});

describe("the facts of a summary", () => {
  const posture = (
    kind: Posture["kind"],
    states: Rated[],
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
