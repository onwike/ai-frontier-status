import { DEFAULTS } from "../../src/domain/settings.ts";
import type { ReportedState } from "../../src/domain/state.ts";
import { html, type Html } from "../../src/looks/html.ts";
import type { ConsoleData } from "../../src/pages/console.ts";
import { COPY } from "../../src/pages/copy.ts";
import type { PageData } from "../../src/pages/data.ts";
import type { Records } from "../../src/pages/engineering-data.ts";
import type { Owner, Version } from "../../src/pages/frame.ts";
import { SEED_CATALOG } from "../../src/seed-catalog.ts";
import { MESSAGE } from "../pages/messages.ts";
import { build, noRecords, records, spending } from "../pages/records.ts";
import { at, listing, READER, sample } from "../pages/sample.ts";
import { dataFor, overcome } from "../pages/scenarios.ts";

/** What a page is drawn from. */
export interface Given {
  data: PageData;
  recorded: Partial<Records>;
  owner: Owner;
  version: Version | undefined;
  /** What the contact Worker puts on the page. */
  contact: Html | null;
  /** Whether the public view of the requests has one to show. */
  hasPipeline: boolean;
}

/** What isn't as usual, and the addresses that then say something else. */
interface Situation {
  paths: readonly string[];
  when: string;
  given: Partial<Given>;
}

export const USUAL: Given = {
  data: sample(),
  recorded: { ...records(), build: build(), spending: spending() },
  owner: {
    name: "Jane Doe",
    about: "I’ve kept services running for ten years.",
    linkedin: "https://example.com/in",
    resume: "https://example.com/resume.pdf",
  },
  version: { tag: "1a2b3c4", timestamp: at(13, 14).toISOString() },
  contact: null,
  hasPipeline: false,
};

type Changes = NonNullable<Parameters<typeof sample>[0]>;

const on = (paths: readonly string[], when: string, changes: Changes): Situation => ({
  paths,
  when,
  given: { data: sample(changes) },
});

const degraded = (since = at(13, 15)) => ["Degraded", since] as const;
const down = (since = at(13, 10)) => ["Down", since] as const;
const CASCADE: Changes["trouble"] = {
  "cloudflare/network": degraded(at(13, 10)),
  "openai/chatgpt": degraded(),
  "perplexity/perplexity": degraded(),
  "spacexsi/grok": degraded(at(13, 20)),
};
const OVER = overcome(READER.now, { openai: 5, spacexsi: 10, perplexity: 5 });
const MIXED: Changes = {
  trouble: { "cohere/command": down(), "meta/model-api": degraded() },
  silent: { deepseek: at(13, 9) },
};

/** A board of AWS, WorkOS and the first providers with one product each, which depends on the given platforms. */
function smallBoard(count: number, platforms: readonly string[]): Changes {
  const providers = SEED_CATALOG.providers.slice(0, count).map((provider) => ({
    ...provider,
    products: provider.products.slice(0, 1).map((product) => ({
      ...product,
      dependsOn: product.dependsOn.map((dependency) => ({ ...dependency, on: platforms })),
    })),
  }));
  const shown = SEED_CATALOG.platforms.filter(({ id }) => id === "aws" || id === "workos");
  return { more: { catalog: { ...SEED_CATALOG, providers, platforms: shown } } };
}

/** The first components on OpenAI's status page in these states. */
function reports(...states: ReportedState[]): Changes {
  const { readings } = sample();
  const changed = Object.entries(readings).map(([url, reading]) => {
    if (!url.includes("status.openai.com")) return [url, reading] as const;
    const own = reading.states.map(([id, state], index): [string, ReportedState] => [
      id,
      states[index] ?? state,
    ]);
    return [url, { ...reading, states: own }] as const;
  });
  return { more: { readings: Object.fromEntries(changed) } };
}

const answers = (status: number, headers = {}): Changes => ({
  answers: { "openai/api": { status, headers } },
});

/** OpenAI's API answers in 300 ms, except at the given places. The last place is 291. */
function responses(others: Record<number, number | null>): Changes {
  const { slots } = sample();
  const all = Array.from({ length: 292 }, (_, place) => {
    const other = others[place];
    return other === undefined ? 300 : other;
  });
  return { more: { slots: { ...slots, responses: { ...slots.responses, "openai/api": all } } } };
}

/** The last 30 days of OpenAI's API with normal operation at these times and no reading at any other. */
function readAt(...times: readonly (readonly [from: Date, to: Date])[]): Changes {
  const read = times.map(([from, to]) => ({
    from: from.toISOString(),
    hours: (to.getTime() - from.getTime()) / 3_600_000,
    normal: 3_600_000,
    down: 0,
    known: 3_600_000,
  }));
  return { more: { hours: { ...sample().hours, "openai/api": read } } };
}

const outage = (reference: string, from: Date, to: Date) => ({
  reference,
  openedAt: from.toISOString(),
  closedAt: to.toISOString(),
  worst: "Down" as const,
});

/** Outages of OpenAI's API that are over, the last one first. */
function over(...times: readonly (readonly [from: Date, to: Date])[]): Changes {
  const { slots } = sample();
  const letters = Array.from(slots.states.openai ?? "", (letter, slot) => {
    const time = Date.parse(slots.since) + slot * 5 * 60_000;
    const isIn = times.some(([from, to]) => time >= from.getTime() && time < to.getTime());
    return isIn ? "x" : letter;
  });
  const [last] = times;
  return {
    more: {
      slots: { ...slots, states: { ...slots.states, openai: letters.join("") } },
      incidents: times.flatMap(([from, to]) =>
        ["openai", "openai/api"].map((reference) => outage(reference, from, to)),
      ),
      ended: last ? { openai: last[1].toISOString() } : {},
    },
  };
}

const { reliability, accuracy, runs } = records();
delete runs.parts.email;

/** The Live board with the other ranges of its history chart. */
export const RANGES = ["/?range=7d", "/?range=30d", "/?range=1y"];

export const SITUATIONS: readonly Situation[] = [
  on(
    [
      "/",
      ...RANGES,
      "/providers",
      "/openai",
      "/openai/dots",
      "/anthropic",
      "/platforms/cloudflare",
    ],
    "Cloudflare is degraded, and so are OpenAI, Perplexity and SpaceXSI after it",
    { trouble: CASCADE },
  ),
  on(
    ["/", "/spacexsi"],
    "SpaceXSI was degraded before Cloudflare, and OpenAI and Perplexity after it",
    {
      trouble: { ...CASCADE, "spacexsi/grok": degraded(at(-1, 5)) },
    },
  ),
  on(["/"], "Cloudflare and Perplexity are degraded and no incident is on record", {
    trouble: { "cloudflare/network": degraded(), "perplexity/perplexity": degraded() },
    more: { incidents: [] },
  }),
  on(
    ["/", "/openai/chatgpt"],
    "Google Cloud and Cohere are degraded, and so are Azure and Oracle Cloud",
    {
      trouble: {
        "google-cloud/us-central1": degraded(at(13, 10)),
        "cohere/command": degraded(),
        "azure/east-us-2": degraded(),
        "oracle-cloud/us-ashburn-1": degraded(),
      },
    },
  ),
  on(["/", "/openai/chatgpt"], "Cloudflare is down, and Perplexity and Azure are degraded", {
    trouble: {
      "cloudflare/network": down(),
      "perplexity/perplexity": degraded(),
      "azure/east-us-2": degraded(),
    },
  }),
  on(["/", "/openai", "/anthropic"], "Cloudflare is down, and OpenAI and Perplexity are degraded", {
    trouble: {
      "cloudflare/network": down(),
      "openai/chatgpt": degraded(),
      "perplexity/perplexity": degraded(),
    },
  }),
  on(["/"], "Cloudflare is down, and so are OpenAI, Perplexity and SpaceXSI after it", {
    trouble: {
      "cloudflare/network": down(),
      "openai/chatgpt": down(at(13, 15)),
      "perplexity/agent-api": down(at(13, 15)),
      "spacexsi/api": down(at(13, 15)),
    },
  }),
  on(["/"], "Cloudflare and Perplexity are degraded, and OpenAI and SpaceXSI are down", {
    trouble: {
      "cloudflare/network": degraded(at(13, 10)),
      "openai/chatgpt": down(at(13, 15)),
      "perplexity/perplexity": degraded(),
      "spacexsi/api": down(at(13, 15)),
    },
  }),
  on(["/"], "a cascade that is over is on record", { more: { cascade: OVER } }),
  on(["/"], "a cascade that is over and in which the providers were down is on record", {
    more: {
      cascade: { ...OVER, providers: OVER.providers.map((one) => ({ ...one, worst: "Down" })) },
    },
  }),
  on(["/", "/openai", "/openai/chatgpt"], "Cloudflare and WorkOS are down and no provider is", {
    trouble: {
      "cloudflare/network": down(),
      "workos/sso": down(),
      "workos/directory-sync": down(),
    },
  }),
  on(
    ["/", "/cohere", "/deepseek"],
    "Cohere is down, Meta is degraded and DeepSeek has no fresh reading",
    MIXED,
  ),
  on(
    ["/", "/anthropic"],
    "OpenAI and Cohere are down, Anthropic, SpaceXSI and Meta are degraded, and DeepSeek and Perplexity have no fresh reading",
    {
      trouble: {
        "cohere/command": down(),
        "openai/chatgpt": down(),
        "anthropic/claude-api": degraded(),
        "meta/model-api": degraded(),
        "spacexsi/grok": degraded(),
      },
      silent: { deepseek: at(10, 9), perplexity: at(13, 9) },
    },
  ),
  on(["/"], "DeepSeek’s status page has had no reading yet", {
    more: {
      readings: Object.fromEntries(
        Object.entries(sample().readings).filter(([url]) => !url.includes("deepseek")),
      ),
    },
  }),
  on(["/"], "Google Gemini’s record of the last 24 hours ends without a reading", {
    silent: { "google-ai-studio": at(13, 9) },
  }),
  on(
    ["/", "/openai"],
    "OpenAI had two outages this morning",
    over([at(7, 5), at(9, 40)], [at(2, 15), at(2, 45)]),
  ),
  on(["/openai"], "an outage ended two weeks ago", over([at(-330), at(-326)])),
  on(["/"], "OpenAI’s last outage was a year ago", over([at(-9_000), at(-8_996)])),
  on(["/openai/api"], "the last 30 days had nine incidents", {
    more: {
      incidents: Array.from({ length: 9 }, (_, day) =>
        outage("openai/api", at(9 - 24 * day), at(10 - 24 * day)),
      ),
    },
  }),
  on(
    ["/openai/api"],
    "three days in between had no reading",
    readAt([at(-30 * 24), at(-5 * 24)], [at(-2 * 24), at(13)]),
  ),
  on(
    ["/openai/api"],
    "one day in between had no reading",
    readAt([at(-30 * 24), at(-3 * 24)], [at(-2 * 24), at(13)]),
  ),
  on(["/openai/api"], "the last three days had no reading", {
    silent: { openai: at(-2 * 24) },
    ...readAt([at(-30 * 24), at(-2 * 24)]),
  }),
  {
    paths: ["/anthropic"],
    when: "the status page wrote about its incidents",
    given: { data: dataFor("past") },
  },
  on(["/?range=30d", "/openai"], "the board began two days ago", {
    more: {
      hours: Object.fromEntries(
        Object.keys(sample().hours).map((reference) => [
          reference,
          [
            {
              from: at(-48).toISOString(),
              hours: 61,
              normal: 3_600_000,
              down: 0,
              known: 3_600_000,
            },
          ],
        ]),
      ),
    },
  }),
  {
    paths: ["/", "/perplexity"],
    when: "Perplexity’s status page lists none of its products",
    given: { data: listing("perplexity") },
  },
  {
    paths: ["/perplexity"],
    when: "its status page lists one component",
    given: { data: listing("perplexity", "01KZSFD424KQ6VQYV4R0KCA30P") },
  },
  on(["/meta"], "one of its two components is degraded", {
    trouble: { "meta/model-api": degraded() },
  }),
  on(
    ["/openai"],
    "two of its components are down and two are degraded",
    reports("Down", "Down", "Degraded", "Degraded"),
  ),
  on(
    ["/openai"],
    "four of its components are down and four are degraded",
    reports("Down", "Down", "Down", "Down", "Degraded", "Degraded", "Degraded", "Degraded"),
  ),
  on(["/", "/platforms/aws"], "the latest reading of one region is an hour old", {
    silent: { "aws-us-east-1": at(12, 30), "aws-us-east-1-ec2": at(12, 30) },
  }),
  on(["/openai"], "its endpoint asks for a sign-in", answers(401)),
  on(
    ["/", "/openai"],
    "OpenAI’s endpoint limits public access",
    answers(403, { "content-type": "text/html" }),
  ),
  on(["/", "/openai"], "OpenAI’s endpoint returns errors", answers(503)),
  on(["/openai", "/openai/api"], "no response time is on record", {
    more: { slots: { ...sample().slots, responses: {} } },
  }),
  on(["/openai/api"], "one check was slow", responses({ 200: 610 })),
  on(
    ["/openai/api"],
    "three checks were slow and the last one got no response",
    responses({ 200: 610, 201: 520, 260: 903, 291: null }),
  ),
  on(
    ["/openai/api"],
    "12 checks were slow",
    responses(Object.fromEntries(Array.from({ length: 12 }, (_, place) => [200 + place, 640]))),
  ),
  on(
    ["/", "/providers", "/platforms/aws", "/platforms/workos"],
    "the board has one provider and two platforms",
    smallBoard(1, ["aws", "workos/directory-sync"]),
  ),
  on(
    ["/", "/providers", "/openai", "/platforms/aws", "/platforms/workos"],
    "the board has two providers that use WorkOS alone",
    smallBoard(2, ["workos"]),
  ),
  {
    paths: ["/", ...RANGES, "/openai", "/platforms/aws", "/engineering"],
    when: "no poll has finished yet",
    given: { data: dataFor("empty"), recorded: { ...noRecords(), build: build() } },
  },
  {
    paths: ["/engineering"],
    when: "the month was calm",
    given: {
      recorded: {
        ...USUAL.recorded,
        reliability: {
          ...reliability,
          polls: { ...reliability.polls, late: 0, missed: 0 },
          hours: [],
          alarms: [],
        },
        accuracy: {
          ...accuracy,
          unknown: { states: 100, unknown: 0, percent: 0, causes: [] },
          cascades: { flagged: 0, confirmed: 0, list: [] },
        },
      },
    },
  },
  {
    paths: ["/engineering"],
    when: "the error budget is spent, one part is overdue, two are switched off and three readings failed",
    given: {
      recorded: {
        ...USUAL.recorded,
        reliability: {
          ...reliability,
          errorBudget: { ...reliability.errorBudget, used: 50, spent: true },
          alarms: ["missing source", "missing component"].map((kind) => ({
            kind,
            subject: "https://status.example.com/feed.json",
            raisedAt: at(12, 52).toISOString(),
            clearedAt: null,
          })),
        },
        accuracy: {
          ...accuracy,
          unknown: {
            states: 100,
            unknown: 3,
            percent: 3,
            causes: ["HTTP error", "no connection", "unknown format"].map((cause) => ({
              cause,
              states: 1,
              percent: 1,
            })),
          },
        },
        runs: {
          ...runs,
          parts: { ...runs.parts, poller: { ...runs.parts.poller, limitMinutes: 0 } },
        },
        build: { ...build(), lighthouse: { pages: 16, lowest: 100, highest: 100 } },
      },
    },
  },
  { paths: ["/engineering"], when: "nothing is on record", given: { recorded: {} } },
  on(["/openai", "/meta", "/data"], "real requests have gone out", {
    more: {
      requests: {
        openai: { at: at(13, 9).toISOString(), ms: 812, asked: 24, answered: 23 },
        meta: { at: at(-1, 9).toISOString(), ms: null, asked: 24, answered: 23 },
      },
    },
  }),
  on(["/data"], "some figures are older than the board’s own polls", {
    more: {
      began: {
        at: at(-24 * 7).toISOString(),
        first: ["google", "meta", "cloudflare", "workos"],
      },
    },
  }),
  {
    paths: ["/engineering"],
    when: "the contact pipeline has a request to show",
    given: { hasPipeline: true },
  },
  { paths: ["/about"], when: "the site has no owner on file", given: { owner: {} } },
  { paths: ["/contact"], when: "the form loads", given: { contact: html`<p>The form</p>` } },
];

/** What changes the lines around every page. */
export const AROUND: Readonly<Record<string, Partial<Given>>> = {
  "one provider is down, one is degraded and one has no fresh reading": { data: sample(MIXED) },
  "the last poll is five minutes old": { data: sample({}, at(13, 27)) },
  "the last poll is 20 minutes old": { data: sample({}, at(13, 12)) },
  "the last poll is three hours old": { data: sample({}, at(10, 12)) },
  "the site has no poll, no owner and no version yet": {
    data: dataFor("empty"),
    owner: {},
    version: undefined,
  },
};

const { submissions, email, logs, diagnostics } = COPY.console;
const now = READER.now.toISOString();
const yesterday = at(-10, 5).toISOString();
const submission = {
  id: "a",
  receivedAt: now,
  standIn: "Dave",
  stage: "Delivered",
  message: MESSAGE,
};

/** The console right after a new look, a test alarm and trouble of each kind. */
export const BUSY: ConsoleData = {
  settings: { ...DEFAULTS, look: "orbit" },
  lookChange: { at: now, old: "chart", new: "orbit" },
  publicLook: "orbit",
  spent: 4.2,
  testAlarm: { at: now, outcome: email.outcomes.sent },
  sent: { alarm: 1, contact: 4, "test alarm": 2 },
  contactBudget: 9,
  pingedAt: now,
  submissions: { list: [submission], more: true },
  requests: [
    { subject: "Bob", detail: submissions.requests.entry("Stored", 1, null), at: now },
    { subject: "Amber", detail: submissions.requests.entry("Any stage", 2, "any note"), at: now },
  ],
  diagnostics: {
    sources: [
      { subject: "https://status.example.com/feed.json", detail: "Refused: HTTP 503", at: now },
    ],
    failures: [
      {
        subject: "https://status.example.com/feed.json",
        detail: diagnostics.failed("Refused: HTTP 503", 2),
        at: now,
      },
      {
        subject: "https://status.example.com/feed.json",
        detail: diagnostics.failed("Timeout: 10000 ms", 1),
        at: now,
      },
    ],
    alarms: [{ subject: COPY.engineering.reliability.jobs.poll, detail: "Overdue job", at: now }],
    fallbacks: [{ subject: "Chart", detail: "", at: null }],
    logs: [
      {
        subject: "There is no page data yet.",
        detail: logs.entry("warning", "ai-frontier-status", 3),
        at: now,
      },
      {
        subject: "The page data can’t be read.",
        detail: logs.entry("error", "ai-frontier-status", 1),
        at: now,
      },
    ],
    realRequests: [
      { subject: "Anthropic, claude-haiku-5-5", detail: diagnostics.answer(640, 2598), at: now },
      { subject: "OpenAI, gpt-6-luna", detail: "No text", at: now },
    ],
  },
};

const testAlarmOf = (outcome: string) => ({ ...BUSY, testAlarm: { at: now, outcome } });

/** The console at other times. */
export const CONSOLE: Readonly<Record<string, ConsoleData>> = {
  "nothing has happened yet": {
    settings: DEFAULTS,
    lookChange: null,
    publicLook: null,
    spent: null,
    testAlarm: null,
    sent: {},
    contactBudget: null,
    pingedAt: null,
    submissions: { list: [], more: false },
    requests: [],
    diagnostics: {
      sources: [],
      failures: [],
      alarms: [],
      fallbacks: [],
      logs: [],
      realRequests: [],
    },
  },
  "the new look and the test alarm are a day old, and one message can’t be opened": {
    ...BUSY,
    lookChange: { at: yesterday, old: "chart", new: "orbit" },
    testAlarm: { at: yesterday, outcome: email.outcomes.sent },
    pingedAt: yesterday,
    submissions: { list: [{ ...submission, message: null }], more: false },
  },
  "the mail service refuses the test alarm": testAlarmOf(email.outcomes.refused("503")),
  "the budget has no room for the test alarm": testAlarmOf(email.outcomes.spent),
  "the test alarm fails": testAlarmOf(email.outcomes.failed),
  "nobody can read the submissions": { ...BUSY, submissions: null },
};
