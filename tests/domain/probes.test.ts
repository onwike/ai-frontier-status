import { describe, expect, test } from "vitest";
import {
  agreement,
  currentClass,
  disagreement,
  FAILED_PROBES_FOR_DOWN,
  probeClass,
  type Probe,
} from "../../src/domain/probes.ts";

const answer = (status: number, headers: Record<string, string> = {}): Probe => ({
  status,
  headers,
});
const WEB_PAGE = { "content-type": "text/html; charset=UTF-8" };
const JSON_ANSWER = { "content-type": "application/json" };

describe("Probe class", () => {
  // The status and headers each endpoint sent back on December 26, 2026.
  test.each([
    ["chatgpt.com", "Reachability", answer(200, WEB_PAGE)],
    ["the OpenAI API without a key", "Authenticated", answer(401, JSON_ANSWER)],
    ["the Gemini API without a key", "Authenticated", answer(403, JSON_ANSWER)],
    ["claude.ai", "Restricted", answer(403, { ...WEB_PAGE, "cf-mitigated": "challenge" })],
    ["chat.deepseek.com", "Restricted", answer(403, WEB_PAGE)],
  ])("%s reads as %s", (_, expected, probe) => {
    expect(probeClass([probe])).toBe(expected);
  });

  test("a Cloudflare challenge reads as Restricted, whatever its content type", () => {
    expect(probeClass([answer(403, { ...JSON_ANSWER, "cf-mitigated": "challenge" })])).toBe(
      "Restricted",
    );
  });

  test("a 403 without a content type reads as Authenticated", () => {
    expect(probeClass([answer(403)])).toBe("Authenticated");
  });

  test("only a 403 that comes as a web page or a challenge reads as Restricted", () => {
    expect(probeClass([answer(401, WEB_PAGE)])).toBe("Authenticated");
    expect(probeClass([answer(404, WEB_PAGE)])).toBe("Reachability");
    expect(probeClass([answer(429, WEB_PAGE)])).toBe("Reachability");
    expect(probeClass([answer(429, { "cf-mitigated": "challenge" })])).toBe("Reachability");
    expect(probeClass([answer(403, { "content-type": "text/plain" })])).toBe("Authenticated");
  });

  test("the newest answer decides", () => {
    expect(probeClass([answer(200), answer(403, WEB_PAGE)])).toBe("Restricted");
    expect(probeClass([answer(403, WEB_PAGE), answer(403, JSON_ANSWER)])).toBe("Authenticated");
    expect(probeClass([answer(403, WEB_PAGE), answer(200)])).toBe("Reachability");
  });

  test("a 403 never counts as a failed probe, however many come in a row", () => {
    const refusals = [answer(403, WEB_PAGE), answer(403, WEB_PAGE), answer(403, WEB_PAGE)];
    expect(probeClass(refusals)).toBe("Restricted");
  });
});

describe("Down", () => {
  const working = answer(200);
  const noAnswer = null;
  const serverError = answer(500);

  test("two failed probes change nothing, and the third means Down", () => {
    expect(FAILED_PROBES_FOR_DOWN).toBe(3);
    expect(probeClass([working, noAnswer])).toBe("Reachability");
    expect(probeClass([working, noAnswer, serverError])).toBe("Reachability");
    expect(probeClass([working, noAnswer, serverError, noAnswer])).toBe("Down");
  });

  test("one answer starts the count again", () => {
    expect(probeClass([noAnswer, noAnswer, working])).toBe("Reachability");
    expect(probeClass([noAnswer, noAnswer, working, noAnswer, noAnswer])).toBe("Reachability");
  });

  test.each([
    [499, "Reachability"],
    [500, "Down"],
    [502, "Down"],
    [504, "Down"],
    [520, "Down"],
  ])("three answers of %i in a row mean %s", (status, expected) => {
    expect(probeClass([answer(status), answer(status), answer(status)])).toBe(expected);
  });

  test("without an answer or three failures in a row there's no result", () => {
    expect(probeClass([])).toBeNull();
    expect(probeClass([noAnswer, serverError])).toBeNull();
  });
});

test("the class holds until the newest probe is 15 minutes old", () => {
  const at = new Date("2026-12-27T07:01:00Z");
  const later = (minutes: number) => new Date(at.getTime() + minutes * 60_000);
  const latest = { at, results: [answer(200)] };
  expect(currentClass(latest, later(15))).toBe("Reachability");
  expect(currentClass(latest, later(16))).toBeNull();
  expect(currentClass(undefined, at)).toBeNull();
});

describe("Probes beside the official state", () => {
  test.each([
    ["Operational", "Reachability", true],
    ["Operational", "Authenticated", true],
    ["Operational", "Down", false],
    ["Down", "Down", true],
    ["Down", "Reachability", false],
    ["Down", "Authenticated", false],
  ] as const)("%s and %s: agree is %s", (state, found, agree) => {
    expect(agreement(state, found)).toBe(agree);
  });

  test("a state that says nothing about the endpoint can't be compared", () => {
    for (const state of ["Degraded", "Unknown", "Not listed"] as const) {
      expect(agreement(state, "Reachability")).toBeNull();
      expect(agreement(state, "Down")).toBeNull();
    }
  });

  test("a limit on public access and probes that settle nothing can't be compared", () => {
    for (const state of ["Operational", "Down"] as const) {
      expect(agreement(state, "Restricted")).toBeNull();
      expect(agreement(state, null)).toBeNull();
    }
  });

  test("readings in a row that disagree make one disagreement", () => {
    let open = false;
    const events = [true, false, false, null, false, true, true, false].map((agrees) => {
      const event = disagreement(open, agrees);
      if (event !== null) open = event === "begins";
      return event;
    });
    expect(events).toEqual([null, "begins", null, null, null, "ends", null, "begins"]);
  });
});
