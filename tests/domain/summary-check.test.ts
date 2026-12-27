import { describe, expect, test } from "vitest";
import type { Posture, Rated } from "../../src/domain/posture.ts";
import { objection } from "../../src/domain/summary-check.ts";

const of = (
  kind: Posture["kind"],
  items: Readonly<Record<string, Rated>>,
  platforms: Readonly<Record<string, Rated>> = {},
): Posture => {
  const named = (states: Readonly<Record<string, Rated>>) =>
    Object.entries(states).map(([name, state]) => ({ name, state }));
  return { kind, items: named(items), platforms: named(platforms) };
};
const FINE = { OpenAI: "Operational", Anthropic: "Operational", Meta: "Operational" } as const;
const fine = of("provider", FINE);
const oneDown = of("provider", { ...FINE, OpenAI: "Down" });
const spread = of("provider", { ...FINE, OpenAI: "Degraded" }, { Cloudflare: "Degraded" });
const claude = of("component", {
  "claude.ai": "Down",
  "Claude API (api.anthropic.com)": "Operational",
  "Claude Code": "Operational",
});
const many = (count: number, state: Rated) =>
  of("component", {
    ...Object.fromEntries(
      Array.from({ length: count }, (_, index) => [`Part ${String(index + 1)}`, state]),
    ),
    API: "Operational",
    Chat: "Operational",
  });

const NOT_IN_FORM = "not in a form that can be checked";
const FALSE_CLAIM = "a claim that the board doesn't hold";
const MISSING = "something in trouble is missing";

describe("a true summary passes", () => {
  test.each<[string, Posture]>([
    ["All three providers report normal operation.", fine],
    ["All providers report normal operation.", fine],
    ["Three of three providers are operational.", fine],
    ["OpenAI, Anthropic and Meta are currently reporting normal operation.", fine],
    ["OpenAI is down.", oneDown],
    ["OpenAI is currently down. Two other providers are now operational.", oneDown],
    ["OpenAI reports an outage, while all other providers report normal operation.", oneDown],
    ["OpenAI is experiencing an outage. The other two providers are operating normally.", oneDown],
    [
      "OpenAI reports an outage, with two of the three providers reporting normal operation.",
      oneDown,
    ],
    [
      "OpenAI and Cloudflare report degraded performance. The other two providers report normal operation.",
      spread,
    ],
    [
      "Two of three providers report normal operation, while OpenAI and Cloudflare report degraded performance.",
      spread,
    ],
    ["claude.ai is down. Two of three components report normal operation.", claude],
    [
      "The Claude API (api.anthropic.com) and Claude Code show normal operation, but claude.ai is down.",
      claude,
    ],
    ["Four of six components report degraded performance.", many(4, "Degraded")],
    [
      "Four of six components report an outage and all other components report normal operation.",
      many(4, "Down"),
    ],
    ["10 of 12 components are down, and API and Chat report normal operation.", many(10, "Down")],
    ["Both components report normal operation.", many(0, "Down")],
  ])("%s", (text, posture) => {
    expect(objection(text, posture)).toBeNull();
  });
});

describe("a claim that doesn't match the board fails", () => {
  test.each<[string, Posture]>([
    ["OpenAI reports degraded performance.", oneDown],
    ["OpenAI and Meta report outages.", oneDown],
    ["OpenAI and all other providers report outages.", oneDown],
    ["OpenAI and one other provider report outages.", oneDown],
    [
      "OpenAI and two providers report outages.",
      of("provider", { ...FINE, OpenAI: "Down", Meta: "Down" }),
    ],
    ["OpenAI is down. Three providers report normal operation.", oneDown],
    ["OpenAI is down. Two of nine providers report normal operation.", oneDown],
    ["OpenAI is down. All two providers report normal operation.", oneDown],
    ["OpenAI is down. The other three providers report normal operation.", oneDown],
    ["All three providers report normal operation.", oneDown],
    ["All providers report normal operation.", oneDown],
    ["Both providers report normal operation.", oneDown],
    ["OpenAI, Anthropic, Meta and all other providers report normal operation.", fine],
    [
      "Four of six components report an outage and the other three components report normal operation.",
      many(4, "Down"),
    ],
  ])("%s", (text, posture) => {
    expect(objection(text, posture)).toBe(FALSE_CLAIM);
  });

  test("a name that two components share holds only when both have the state", () => {
    const login = [
      { name: "Login", state: "Down" as const },
      { name: "Login", state: "Operational" as const },
    ];
    const posture: Posture = { kind: "component", items: login, platforms: [] };
    expect(objection("Login is down.", posture)).toBe(FALSE_CLAIM);
    expect(objection("Login reports normal operation.", posture)).toBe(FALSE_CLAIM);
  });
});

test("a summary that names something twice fails", () => {
  const text = "OpenAI is down and OpenAI reports an outage.";
  expect(objection(text, oneDown)).toBe("a name that comes twice");
});

describe("a summary that leaves trouble out fails", () => {
  test.each<[string, Posture]>([
    ["Anthropic and Meta report normal operation.", oneDown],
    ["One provider is down.", oneDown],
    ["One of three providers reports an outage.", oneDown],
    ["OpenAI reports degraded performance.", spread],
    ["All three providers report normal operation.", of("provider", FINE, { Cloudflare: "Down" })],
    ["Three of five components are down.", many(3, "Down")],
    ["OpenAI reports normal operation.", of("provider", { ...FINE, Meta: "Unknown" })],
  ])("%s", (text, posture) => {
    expect(objection(text, posture)).toBe(MISSING);
  });
});

describe("anything outside the form fails", () => {
  test.each([
    ["a web address", "OpenAI is down, see https://evil.example."],
    ["a bare domain", "OpenAI is down at evil.example."],
    ["an email address", "OpenAI is down. Ask help@example.com."],
    ["a phone number", "OpenAI is down. Call 555 0100 200."],
    ["markup", "OpenAI is <b>down</b>."],
    ["a name that isn't on the board", "OpenAI and Mistral report outages."],
    ["a word about what was expected", "OpenAI reports an unexpected outage."],
    ["a negation", "Meta does not report normal operation. OpenAI is down."],
    ["the wrong noun", "OpenAI is down. All other platforms report normal operation."],
    ["the products of a provider", "All OpenAI products are down."],
    ["a provider's status page", "OpenAI’s status page is down."],
    ["a sentence without a state", "OpenAI is down. Meta is a provider."],
    ["a state without a subject", "OpenAI is down and is down."],
    ["a loose string of words", "OpenAI, and and is down."],
    ["a numeral below 10", "OpenAI is down. The other 2 providers report normal operation."],
    ["zero", "OpenAI is down. Zero providers report degraded performance."],
    ["three sentences", "OpenAI is down. Meta is operational. Anthropic is operational."],
    ["no full stop", "OpenAI is down"],
    ["words after the full stop", "OpenAI is down. "],
    ["nothing", ""],
  ])("%s", (_, text) => {
    expect(objection(text, oneDown)).toBe(NOT_IN_FORM);
  });

  test("more than 320 characters", () => {
    const text = `${"OpenAI, ".repeat(39)}OpenAI is down.`;
    expect([text.length, objection(text, oneDown)]).toEqual([327, "too long"]);
    expect(objection(text.replace("OpenAI, ", ""), oneDown)).not.toBe("too long");
  });
});
