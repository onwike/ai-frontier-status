import { describe, expect, test } from "vitest";
import { saysFacts } from "../../src/domain/summary-check.ts";

const BOARD = [
  "OpenAI and Cohere report outages.",
  "Anthropic reports degraded performance.",
  "All other providers report normal operation.",
];
const PARTS = [
  "claude.ai is down.",
  "Five of 12 components report degraded performance.",
  "The other component reports normal operation.",
];
const NAMED_ALL = ["command is down.", "All Endpoints reports degraded performance."];

describe("a summary that says its facts passes", () => {
  test.each([
    [
      "OpenAI and Cohere report outages and Anthropic reports degraded performance. All other providers report normal operation.",
      BOARD,
    ],
    [
      "OpenAI and Cohere report outages, while Anthropic reports degraded performance, and all other providers report normal operation.",
      BOARD,
    ],
    [
      "OpenAI and Cohere report outages. Anthropic reports degraded performance while all other providers report normal operation.",
      BOARD,
    ],
    [
      "claude.ai is down and five of 12 components report degraded performance. The other component reports normal operation.",
      PARTS,
    ],
    [
      "claude.ai is down. Five of 12 components report degraded performance and the other component reports normal operation.",
      PARTS,
    ],
    ["command is down and All Endpoints reports degraded performance.", NAMED_ALL],
  ])("%s", (text, facts) => {
    expect(saysFacts(text, facts)).toBe(true);
  });
});

describe("any other text fails", () => {
  const TROUBLE = "OpenAI and Cohere report outages and Anthropic reports degraded performance";
  const OTHERS = "All other providers report normal operation.";
  test.each([
    ["a capital letter inside a sentence", `${TROUBLE}, while ${OTHERS}`],
    [
      "a small letter at the start of one",
      `${TROUBLE}. all other providers report normal operation.`,
    ],
    ["other words for a state", `OpenAI and Cohere are down and Anthropic is degraded. ${OTHERS}`],
    [
      "another state",
      `OpenAI and Cohere report outages and Anthropic reports an outage. ${OTHERS}`,
    ],
    ["a count in place of the names", `Three of eight providers report issues. ${OTHERS}`],
    [
      "a name that is missing",
      `OpenAI reports an outage and Anthropic reports degraded performance. ${OTHERS}`,
    ],
    ["a name that isn't on the board", `${TROUBLE} and Mistral reports an outage. ${OTHERS}`],
    ["a fact that is missing", `OpenAI and Cohere report outages. ${OTHERS}`],
    ["the others without a name", OTHERS],
    ["a fact that comes twice", `${TROUBLE}. ${OTHERS} ${OTHERS}`],
    ["the others first", `${OTHERS} ${TROUBLE}.`],
    ["three sentences", BOARD.join(" ")],
    ["a web address", `${TROUBLE}, see https://evil.example. ${OTHERS}`],
    ["a bare domain", `${TROUBLE} at evil.example. ${OTHERS}`],
    ["an email address", `${TROUBLE}. ${OTHERS} Ask help@example.com.`],
    ["a phone number", `${TROUBLE}. ${OTHERS} Call 555 0100 200.`],
    ["markup", `<b>${TROUBLE}</b>. ${OTHERS}`],
    [
      "a word about what was expected",
      `${TROUBLE.replace("outages", "unexpected outages")}. ${OTHERS}`,
    ],
    ["no full stop", `${TROUBLE}. ${OTHERS.slice(0, -1)}`],
    ["a space at the end", `${TROUBLE}. ${OTHERS} `],
    ["nothing", ""],
  ])("%s", (_, text) => {
    expect(saysFacts(text, BOARD)).toBe(false);
  });
});
