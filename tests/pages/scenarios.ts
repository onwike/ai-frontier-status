import { noData, SLOT_MS, type PageData } from "../../src/pages/data.ts";
import { SEED_CATALOG } from "../../src/seed-catalog.ts";
import { READER, sample } from "./sample.ts";

/** A time on the grid of the polls. */
const before = (now: Date, minutes: number): Date =>
  new Date(Math.floor(now.getTime() / SLOT_MS) * SLOT_MS - minutes * 60_000);

/** Response times that differ by product and rise and fall over the day. */
function lively(data: PageData): PageData {
  const responses = Object.fromEntries(
    Object.keys(data.slots.responses).map((reference, line) => [
      reference,
      Array.from({ length: 292 }, (_, slot) => {
        const wave = Math.sin((slot + line * 40) / 23) * 40 + Math.sin(slot * (line + 2)) * 25;
        return slot % 97 === 60 ? 640 : Math.round(170 + line * 15 + wave);
      }),
    ]),
  );
  return { ...data, slots: { ...data.slots, responses } };
}

type Notices = PageData["notices"];

/** What a status page wrote: the title, and each update with the minutes since the start. */
const notice = (start: Date, title: string, ...steps: [minutes: number, text: string][]) => ({
  title,
  steps: steps.map(([minutes, text]) => ({
    at: new Date(start.getTime() + minutes * 60_000).toISOString(),
    text,
  })),
});

/** Incidents of Anthropic's products that are over: product, days ago, minutes, and the notices. */
const PAST: readonly [string, number, number, (start: Date) => Notices[string][]][] = [
  [
    "claude-api",
    2,
    50,
    (start) => [
      notice(
        start,
        "Elevated errors on the Claude API",
        [0, "Investigating elevated error rates."],
        [25, "Cause found and a fix is rolling out."],
        [50, "Resolved."],
      ),
    ],
  ],
  [
    "claude-ai",
    8,
    35,
    (start) => [
      notice(
        start,
        "Slow responses on claude.ai",
        [0, "Investigating slow responses."],
        [35, "Resolved."],
      ),
    ],
  ],
  ["claude-code", 12, 25, () => []],
  [
    "claude-ai",
    20,
    4 * 1_440,
    (start) => [
      notice(
        start,
        "Sign-in failures in the iOS app",
        [0, "Investigating sign-in failures."],
        [2_900, "Resolved."],
      ),
      notice(
        start,
        "Slow file uploads",
        [1_500, "Investigating slow uploads."],
        [5_760, "Resolved."],
      ),
    ],
  ],
  [
    "claude-api",
    22,
    20,
    (start) => [
      notice(start, "Batch results arrive late", [0, "Investigating."], [20, "Resolved."]),
    ],
  ],
  [
    "claude-api",
    26,
    35,
    (start) => [
      notice(
        start,
        "Console sign-in failures",
        [0, "Investigating."],
        [17, "Monitoring a fix."],
        [35, "Resolved."],
      ),
    ],
  ],
];

function past(now: Date): Pick<PageData, "incidents" | "notices"> {
  const notices: Notices = {};
  const incidents = PAST.flatMap(([product, days, minutes, write]) => {
    const start = before(now, days * 1_440);
    const written = write(start);
    const keys = written.map((one, index) => {
      const key = `${product} ${String(days)} ${String(index)}`;
      notices[key] = one;
      return key;
    });
    const [first] = written;
    return ["anthropic", `anthropic/${product}`].map((reference) => ({
      reference,
      openedAt: start.toISOString(),
      closedAt: new Date(start.getTime() + minutes * 60_000).toISOString(),
      worst: "Degraded" as const,
      ...(first && { told: { title: first.title, notices: keys } }),
    }));
  });
  return { incidents, notices };
}

/** Trouble at Cloudflare three days ago, and after how many minutes it reached which providers. */
export function overcome(
  now: Date,
  reached: Readonly<Record<string, number>>,
): NonNullable<PageData["cascade"]> {
  const incident = (reference: string, minute: number) => ({
    reference,
    openedAt: before(now, 3 * 1_440 + 20 - minute).toISOString(),
    closedAt: before(now, 3 * 1_440 - 25).toISOString(),
    worst: "Degraded" as const,
  });
  return {
    platform: incident("cloudflare", 0),
    providers: Object.entries(reached).map(([reference, minute]) => incident(reference, minute)),
  };
}

/** The states that the design of every page covers. */
export const scenarios: Readonly<Record<string, (now: Date) => PageData>> = {
  quiet: (now) =>
    lively(sample({ more: { ended: { openai: before(now, 20_000).toISOString() } } }, now)),
  cascade: (now) =>
    lively(
      sample(
        {
          trouble: {
            "cloudflare/network": ["Degraded", before(now, 20)],
            "openai/chatgpt": ["Degraded", before(now, 15)],
            "perplexity/perplexity": ["Degraded", before(now, 15)],
            "spacexsi/grok": ["Degraded", before(now, 10)],
          },
          told: {
            "openai/chatgpt": notice(before(now, 16), "Elevated errors on ChatGPT", [
              0,
              "Investigating elevated error rates on ChatGPT.",
            ]),
            "perplexity/perplexity": notice(before(now, 17), "Elevated errors on Perplexity", [
              0,
              "Investigating elevated errors.",
            ]),
          },
        },
        now,
      ),
    ),
  blackout: (now) =>
    lively(
      sample(
        {
          trouble: {
            "cloudflare/network": ["Down", before(now, 20)],
            "openai/chatgpt": ["Down", before(now, 15)],
            "perplexity/perplexity": ["Degraded", before(now, 15)],
            "spacexsi/api": ["Down", before(now, 15)],
          },
        },
        now,
      ),
    ),
  outage: (now) =>
    lively(
      sample(
        {
          trouble: { "cohere/command": ["Down", before(now, 85)] },
          told: {
            "cohere/command": notice(before(now, 86), "Command unavailable", [
              0,
              "Investigating failed requests on Command.",
            ]),
          },
          more: {
            requests: {
              cohere: { at: before(now, 22).toISOString(), ms: null, asked: 24, answered: 22 },
            },
          },
        },
        now,
      ),
    ),
  past: (now) => lively(sample({ more: past(now) }, now)),
  replay: (now) => {
    const cascade = overcome(now, { openai: 5, spacexsi: 10, perplexity: 5 });
    return lively(sample({ more: { cascade } }, now));
  },
  stale: (now) => {
    const silent = { deepseek: before(now, 21), "aws-us-east-1": before(now, 21) };
    return lively(sample({ silent }, now));
  },
  limited: (now) =>
    lively(
      sample(
        {
          answers: {
            "openai/api": { status: 403, headers: { "cf-mitigated": "challenge" } },
            "cohere/command": null,
          },
        },
        now,
      ),
    ),
  empty: (now) => noData(SEED_CATALOG, now),
};

/** The data of a scenario, as if it had been collected just before the given time. */
export function dataFor(scenario: string, now = READER.now): PageData {
  const make = scenarios[scenario];
  if (make === undefined) throw new Error(`There is no scenario ${scenario}.`);
  return make(now);
}
