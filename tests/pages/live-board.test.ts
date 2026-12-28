import { describe, expect, test } from "vitest";
import { boardAt, LETTERS, type PageData } from "../../src/pages/data.ts";
import { boardState, liveBoard } from "../../src/pages/live-board.ts";
import { SEED_CATALOG } from "../../src/seed-catalog.ts";
import { at, listing, READER, sample } from "./sample.ts";

const board = (data: PageData) => liveBoard(data, READER, "24h");
const overviewOf = (data: PageData) =>
  board(data)
    .overview.map(({ text }) => text)
    .join(" ");
/** The words with a mark, and its colour. */
const markOf = (data: PageData) => {
  const { headline, overview, tone } = board(data);
  const marked = [
    ...(headline.mark ? [headline.marked] : []),
    ...overview.flatMap(({ text, mark }) => (mark ? [text] : [])),
  ];
  return [marked.join(" "), tone];
};
const rowOf = (data: PageData, id: string) => {
  const row = board(data).providers.find((provider) => provider.id === id);
  if (row === undefined) throw new Error(`The board has no ${id}.`);
  return row;
};
const platformOf = (data: PageData, id: string) =>
  board(data).platforms.find((platform) => platform.id === id);
const headlineOf = (data: PageData) => {
  const { lead, marked } = board(data).headline;
  return `${lead} ${marked}`;
};

const QUIET = sample();
const CASCADE = sample({
  trouble: {
    "cloudflare/network": ["Degraded", at(13, 10)],
    "openai/chatgpt": ["Degraded", at(13, 15)],
    "perplexity/perplexity": ["Degraded", at(13, 15)],
    "spacexsi/grok": ["Degraded", at(13, 15)],
  },
});
const OUTAGE = sample({ trouble: { "cohere/command": ["Down", at(13, 5)] } });
const STALE = sample({ silent: { deepseek: at(13, 9, 30) } });
const ALL_NORMAL =
  "OpenAI, Anthropic, Google Gemini, SpaceXSI, DeepSeek, Cohere, Perplexity and Meta report normal operation.";

describe("Everything works", () => {
  const { time, headline, counts, issues, timeline } = board(QUIET);

  test("the headline says so, and the overview names every provider", () => {
    expect(headline.lead).toBe("All eight");
    expect(markOf(QUIET)).toEqual(["providers report normal operation.", "Operational"]);
    expect(overviewOf(QUIET)).toBe(ALL_NORMAL);
    expect(timeline).toBeNull();
  });

  test("the page gives its time and its counts", () => {
    expect(time).toBe("Thursday, December 17 · 1:31 PM EST");
    expect(counts.map(({ count }) => count)).toEqual([8, 0, 0, 0]);
    expect(issues).toBe("No provider reports an issue.");
  });

  test("a row shows the day and when its last incident ended", () => {
    const row = rowOf(sample({ more: { ended: { openai: at(-325, 5).toISOString() } } }), "openai");
    expect(row).toMatchObject({
      change: "Changed Dec 3, 11:05 AM",
      quartersLabel: "Last 24 hours in 15-minute steps: operational throughout.",
      availability: "100.00%",
      probe: {
        nominal: "300 ms",
        troubledFrom: null,
        label: "Probe response time, last 24 hours: nominal 300 ms, highest 310 ms, latest 290 ms.",
      },
      panel: {
        hint: "OpenAI, operational. Shows what it runs on.",
        text: "Runs on Azure, AWS, Google Cloud, Oracle Cloud and Cloudflare and uses WorkOS for directory sync.",
      },
    });
    expect(new Set(row.quarters)).toEqual(new Set(["Operational"]));
  });

  test("a provider that hosts itself says that", () => {
    const { panel, platforms } = rowOf(QUIET, "deepseek");
    expect(panel.text).toBe("The hosted API and chat app run on in-house infrastructure.");
    expect(platforms).toEqual([]);
  });

  test("a provider without a platform or a line of its own has nothing to select", () => {
    expect(rowOf(QUIET, "meta").panel).toEqual({ hint: "Meta, operational.", text: "" });
  });
});

describe("Trouble spreads from a platform", () => {
  const { counts, issues, timeline } = board(CASCADE);

  test("the headline names the platform, and the overview the providers", () => {
    expect(headlineOf(CASCADE)).toBe(
      "Cloudflare and three providers that depend on it report degraded performance.",
    );
    expect(overviewOf(CASCADE)).toBe(
      "OpenAI, SpaceXSI and Perplexity report degraded performance. Anthropic, Google Gemini, DeepSeek, Cohere and Meta report normal operation.",
    );
    expect(markOf(CASCADE)).toEqual(["that depend on it report degraded performance.", "Degraded"]);
    expect(counts.map(({ count }) => count)).toEqual([5, 3, 0, 0]);
    expect(issues).toBe("Three providers report issues.");
  });

  test("a row says since when, and which of its platforms is in trouble", () => {
    const row = rowOf(CASCADE, "openai");
    expect(row).toMatchObject({
      state: "Degraded",
      change: "Changed 1:15 PM today",
      quartersLabel: "Last 24 hours in 15-minute steps: degraded since 1:15 PM.",
      availability: "98.86%",
      probe: { troubledFrom: 94 },
      panel: { hint: "OpenAI, degraded. Shows what it runs on." },
    });
    const { platforms } = row;
    expect(platforms.filter(({ troubled }) => troubled).map(({ code }) => code)).toEqual(["CF"]);
    expect(platforms.filter(({ reached }) => reached).map(({ code }) => code)).toEqual(["CF"]);
  });

  test("a provider that works isn't reached, although its platform is in trouble", () => {
    expect(rowOf(CASCADE, "anthropic").platforms).toContainEqual({
      id: "cloudflare",
      code: "CF",
      troubled: true,
      reached: false,
    });
  });

  test("the platform says since when and who runs on it", () => {
    expect(platformOf(CASCADE, "cloudflare")).toMatchObject({
      state: "Degraded",
      stateText: "Degraded since 1:10 PM",
      panel: {
        hint: "Cloudflare, degraded since 1:10 PM. Shows which providers run on it.",
        text: "OpenAI, Anthropic, SpaceXSI and Perplexity run on it. Degraded performance since 1:10 PM.",
      },
    });
  });

  test("the timeline puts them in the order of their times", () => {
    expect(timeline).toEqual({
      title: "How the degradation spread",
      range: "1:10 PM to 1:20 PM",
      line: "All three went degraded within five minutes of Cloudflare.",
      minutes: 10,
      points: [
        { names: "Cloudflare", time: "1:10 PM", minute: 0 },
        { names: "OpenAI, SpaceXSI and Perplexity", time: "1:15 PM", minute: 5 },
      ],
      isPast: false,
    });
  });
});

test.each([
  [
    "one provider",
    { "openai/chatgpt": ["Degraded", at(13, 10)] },
    "OpenAI went degraded within five minutes of Cloudflare.",
  ],
  [
    "two at different times",
    { "openai/chatgpt": ["Degraded", at(13, 15)], "spacexsi/grok": ["Degraded", at(13, 25)] },
    "Both went degraded within 15 minutes of Cloudflare.",
  ],
  [
    "one that is down",
    { "openai/chatgpt": ["Down", at(13, 10)] },
    "OpenAI went down within five minutes of Cloudflare.",
  ],
  [
    "two, and one of them is down",
    { "openai/chatgpt": ["Down", at(13, 15)], "spacexsi/grok": ["Degraded", at(13, 20)] },
    "Both went degraded or down within 10 minutes of Cloudflare.",
  ],
  [
    "three that are down",
    {
      "openai/chatgpt": ["Down", at(13, 15)],
      "perplexity/agent-api": ["Down", at(13, 15)],
      "spacexsi/api": ["Down", at(13, 15)],
    },
    "All three went down within five minutes of Cloudflare.",
  ],
  [
    "three, and one of them is down",
    {
      "openai/chatgpt": ["Degraded", at(13, 15)],
      "perplexity/perplexity": ["Degraded", at(13, 15)],
      "spacexsi/api": ["Down", at(13, 15)],
    },
    "All three went degraded or down within five minutes of Cloudflare.",
  ],
  [
    "one that was in trouble before",
    {
      "openai/chatgpt": ["Degraded", at(13, 15)],
      "perplexity/perplexity": ["Degraded", at(13, 20)],
      "spacexsi/grok": ["Degraded", at(9)],
    },
    "OpenAI and Perplexity went degraded within 10 minutes of Cloudflare.",
  ],
  [
    "two that are down, after one that was degraded before",
    {
      "openai/chatgpt": ["Down", at(13, 15)],
      "perplexity/agent-api": ["Down", at(13, 20)],
      "spacexsi/grok": ["Degraded", at(9)],
    },
    "OpenAI and Perplexity went down within 10 minutes of Cloudflare.",
  ],
] as const)("the timeline names who followed the platform: %s", (_, others, line) => {
  const data = sample({
    trouble: { "cloudflare/network": ["Degraded", at(13, 10)], ...others },
  });
  expect(board(data).timeline?.line).toBe(line);
});

test("the timeline says how the trouble of a provider began, whatever became of it", () => {
  const data = sample({
    trouble: {
      "cloudflare/network": ["Degraded", at(13, 10)],
      "openai/chatgpt": ["Down", at(13, 15)],
    },
  });
  const { states } = data.slots;
  const openai = states.openai?.replace(LETTERS.Down, LETTERS.Degraded) ?? "";
  const slots = { ...data.slots, states: { ...states, openai } };
  expect(board({ ...data, slots }).timeline?.line).toBe(
    "OpenAI went degraded within five minutes of Cloudflare.",
  );
});

test("a platform that is down has a timeline of its own", () => {
  const data = sample({
    trouble: {
      "cloudflare/network": ["Down", at(13, 10)],
      "openai/chatgpt": ["Degraded", at(13, 15)],
    },
  });
  expect(board(data).timeline).toMatchObject({
    title: "How the outage spread",
    line: "OpenAI went degraded within five minutes of Cloudflare.",
  });
  expect(platformOf(data, "cloudflare")?.panel.text).toMatch(/run on it\. Down since 1:10 PM\.$/);
});

describe("The last cascade on record", () => {
  const incident = (
    reference: string,
    openedAt: Date,
    worst: "Degraded" | "Down" = "Degraded",
  ) => ({
    reference,
    openedAt: openedAt.toISOString(),
    closedAt: new Date(openedAt.getTime() + 3_600_000).toISOString(),
    worst,
  });
  const MONDAY = at(13 - 72, 10);
  const later = (seconds: number) => new Date(MONDAY.getTime() + seconds * 1000);
  const more = {
    cascade: {
      platform: incident("cloudflare", MONDAY),
      providers: [incident("openai", later(300)), incident("spacexsi", later(900))],
    },
  };

  test("is there with its date while everything works", () => {
    expect(board(sample({ more })).timeline).toEqual({
      title: "How the degradation spread",
      range: "Dec 14, 1:10 PM to 1:30 PM",
      line: "Both went degraded within 15 minutes of Cloudflare.",
      minutes: 20,
      points: [
        { names: "Cloudflare", time: "1:10 PM", minute: 0 },
        { names: "OpenAI", time: "1:15 PM", minute: 5 },
        { names: "SpaceXSI", time: "1:25 PM", minute: 15 },
      ],
      isPast: true,
    });
  });

  test("stays while the state of a provider is unknown", () => {
    const data = sample({ silent: { deepseek: at(13, 9, 30) }, more });
    expect(board(data).timeline?.isPast).toBe(true);
  });

  test.each(["cloudflare/network", "cohere/command"])(
    "gives way to trouble at a platform or a provider alone, such as %s",
    (reference) => {
      const data = sample({ trouble: { [reference]: ["Degraded", at(13, 10)] }, more });
      expect(board(data).timeline).toBeNull();
    },
  );

  test("gives way to the open one", () => {
    const { timeline } = board({ ...CASCADE, ...more });
    expect(timeline).toEqual(board(CASCADE).timeline);
  });

  test("has the date of its reader's zone, and the year of another year", () => {
    const rangeFor = (reader: Partial<typeof READER>) =>
      liveBoard({ ...sample(), ...more }, { ...READER, ...reader }, "24h").timeline?.range;
    expect(rangeFor({ zone: "Asia/Tokyo" })).toBe("Dec 15, 3:10 AM to 3:30 AM");
    expect(rangeFor({ now: new Date("2027-01-02T12:00:00Z") })).toBe(
      "Dec 14, 2026, 1:10 PM to 1:30 PM",
    );
  });

  test("puts providers of the same minute at one point", () => {
    const providers = [
      incident("openai", later(301)),
      incident("spacexsi", later(359)),
      incident("perplexity", later(360)),
    ];
    const cascade = { ...more.cascade, providers };
    expect(board(sample({ more: { cascade } })).timeline?.points.slice(1)).toEqual([
      { names: "OpenAI and SpaceXSI", time: "1:15 PM", minute: 5 },
      { names: "Perplexity", time: "1:16 PM", minute: 6 },
    ]);
  });

  test("says that a provider that was down went degraded or down", () => {
    const providers = [incident("openai", later(300), "Down"), incident("spacexsi", later(900))];
    const lineOf = (count: number) => {
      const cascade = { ...more.cascade, providers: providers.slice(0, count) };
      return board(sample({ more: { cascade } })).timeline?.line;
    };
    expect(lineOf(1)).toBe("OpenAI went degraded or down within five minutes of Cloudflare.");
    expect(lineOf(2)).toBe("Both went degraded or down within 15 minutes of Cloudflare.");
  });

  test("names an outage of the platform", () => {
    const platform = incident("cloudflare", MONDAY, "Down");
    const cascade = { ...more.cascade, platform };
    expect(board(sample({ more: { cascade } })).timeline?.title).toBe("How the outage spread");
  });
});

describe("The headline about a platform", () => {
  test("counts every provider that the trouble reaches, and the overview names them", () => {
    const data = sample({
      trouble: {
        "cloudflare/network": ["Down", at(13, 10)],
        "openai/chatgpt": ["Down", at(13, 15)],
        "perplexity/perplexity": ["Degraded", at(13, 15)],
      },
    });
    expect(headlineOf(data)).toBe(
      "Cloudflare reports an outage, and two providers that depend on it report degraded performance or an outage.",
    );
    expect(overviewOf(data)).toMatch(
      /^OpenAI reports an outage\. Perplexity reports degraded performance\. Anthropic, /,
    );
    expect(rowOf(data, "openai").platforms).toContainEqual({
      id: "cloudflare",
      code: "CF",
      troubled: true,
      reached: true,
    });
  });

  test.each([
    ["Degraded", "Degraded", "Degraded", "that depend on it report degraded performance."],
    ["Down", "Degraded", "Degraded", "that depend on it report degraded performance."],
    ["Down", "Down", "Down", "that depend on it report outages."],
    ["Degraded", "Down", "Down", "that depend on it report outages."],
    ["Down", "Degraded", "Down", "that depend on it report degraded performance or an outage."],
    ["Degraded", "Degraded", "Down", "that depend on it report degraded performance or an outage."],
  ] as const)(
    "marks what it says about the providers: a platform %s, providers %s and %s",
    (platform, one, worst, marked) => {
      const data = sample({
        trouble: {
          "cloudflare/network": [platform, at(13, 10)],
          "openai/chatgpt": [one, at(13, 15)],
          "perplexity/agent-api": [worst, at(13, 15)],
        },
      });
      expect(markOf(data)).toEqual([marked, worst]);
    },
  );

  test("names the platform that the most of them depend on", () => {
    const data = sample({
      trouble: {
        "azure/west-europe": ["Degraded", at(13, 10)],
        "oracle-cloud/us-ashburn-1": ["Degraded", at(13, 10)],
        "openai/chatgpt": ["Degraded", at(13, 15)],
        "spacexsi/api": ["Down", at(13, 15)],
        "perplexity/agent-api": ["Down", at(13, 15)],
      },
    });
    expect(headlineOf(data)).toBe(
      "Oracle Cloud reports degraded performance, and two providers that depend on it report degraded performance or an outage.",
    );
    expect(overviewOf(data)).toBe(
      "SpaceXSI and Perplexity report outages. OpenAI reports degraded performance. Anthropic, Google Gemini, DeepSeek, Cohere and Meta report normal operation.",
    );
  });

  test("names the first of two platforms that reach the same providers", () => {
    const data = sample({
      trouble: {
        "cloudflare/network": ["Degraded", at(13, 5)],
        "azure/west-europe": ["Degraded", at(13, 10)],
        "openai/chatgpt": ["Down", at(13, 15)],
      },
    });
    expect(headlineOf(data)).toBe(
      "Azure reports degraded performance, and one provider that depends on it reports an outage.",
    );
  });

  test("leaves out a provider whose trouble is elsewhere", () => {
    const data = sample({
      trouble: {
        "cloudflare/network": ["Degraded", at(13, 10)],
        "openai/dots": ["Degraded", at(13, 15)],
      },
    });
    expect(headlineOf(data)).toBe("Seven of eight providers report normal operation.");
    expect(rowOf(data, "openai").platforms.filter(({ reached }) => reached)).toEqual([]);
  });
});

test.each([
  ["long before", at(11), at(9)],
  ["more than an hour after", at(11), at(12, 5)],
  ["after more than a day of", at(-11), at(-11, 5)],
])("providers in trouble %s the trouble of their platform make no timeline", (_, start, own) => {
  const data = sample({
    trouble: { "cloudflare/network": ["Degraded", start], "openai/chatgpt": ["Degraded", own] },
  });
  expect(board(data)).toMatchObject({
    headline: { lead: "Cloudflare and one provider" },
    timeline: null,
  });
});

test("trouble starts when its incident opened, whatever the readings say after that", () => {
  const opened: Record<string, Date> = {
    cloudflare: at(13),
    openai: at(13, 5),
    spacexsi: at(13, 20),
  };
  const later = sample({
    trouble: {
      "cloudflare/network": ["Down", at(13, 20)],
      "openai/chatgpt": ["Degraded", at(13, 25)],
      "spacexsi/grok": ["Degraded", at(13, 25)],
    },
  });
  const incidents = later.incidents.map((incident) => ({
    ...incident,
    openedAt: (opened[incident.reference] ?? at(13, 25)).toISOString(),
  }));
  const data = { ...later, incidents };
  expect(rowOf(data, "openai")).toMatchObject({
    change: "Changed 1:05 PM today",
    quartersLabel: "Last 24 hours in 15-minute steps: degraded since 1:05 PM.",
    probe: { troubledFrom: 93 },
  });
  expect(platformOf(data, "cloudflare")?.stateText).toBe("Down since 1:00 PM");
  expect(board(data).timeline).toMatchObject({
    line: "Both went degraded within 20 minutes of Cloudflare.",
    points: [
      { names: "Cloudflare", time: "1:00 PM" },
      { names: "OpenAI", time: "1:05 PM" },
      { names: "SpaceXSI", time: "1:20 PM" },
    ],
  });
});

test("a row has the provider's own time of a change, and the strip and the timeline keep the poll's", () => {
  const data = { ...CASCADE, changed: { openai: at(13, 13, 20).toISOString() } };
  expect(rowOf(data, "openai")).toMatchObject({
    change: "Changed 1:13 PM today",
    quartersLabel: "Last 24 hours in 15-minute steps: degraded since 1:15 PM.",
  });
  expect(rowOf(data, "spacexsi").change).toBe("Changed 1:15 PM today");
  expect(board(data).timeline).toEqual(board(CASCADE).timeline);
});

test.each([
  ["the day before", at(0), at(-1, 58), "Changed Dec 16, 11:58 PM"],
  ["the year before", at(-350 * 24), at(-350 * 24 - 1, 58), "Changed Dec 31, 2025, 11:58 PM"],
])("the provider's own time can lie in %s", (_, noticed, own, line) => {
  const data = {
    ...QUIET,
    ended: { openai: noticed.toISOString() },
    changed: { openai: own.toISOString() },
  };
  expect(rowOf(data, "openai").change).toBe(line);
});

test("a platform in trouble that reaches no provider stays out of the sentences", () => {
  const data = sample({ trouble: { "cloudflare/network": ["Degraded", at(13, 10)] } });
  expect(board(data)).toMatchObject({
    headline: { lead: "All eight", marked: "providers report normal operation.", mark: true },
    overview: [{ text: ALL_NORMAL, mark: false }],
    tone: "Operational",
    timeline: null,
  });
});

describe("One provider is down", () => {
  test("the overview names it, and the mark goes there", () => {
    expect(board(OUTAGE).headline).toEqual({
      lead: "Seven of eight",
      marked: "providers report normal operation.",
      mark: false,
    });
    expect(overviewOf(OUTAGE)).toMatch(/^Cohere reports an outage\. OpenAI, /);
    expect(markOf(OUTAGE)).toEqual(["Cohere reports an outage.", "Down"]);
    expect(rowOf(OUTAGE, "cohere").quartersLabel).toBe(
      "Last 24 hours in 15-minute steps: down since 1:05 PM.",
    );
  });
});

describe("The state of the whole board", () => {
  const stateOf = (data: PageData) => boardState(boardAt(data, READER.now));

  test("is Down while a provider is, and the headline keeps the state that it speaks of", () => {
    const data = sample({
      trouble: {
        "cohere/command": ["Down", at(13, 5)],
        "cloudflare/network": ["Degraded", at(13, 10)],
        "openai/chatgpt": ["Degraded", at(13, 15)],
        "spacexsi/grok": ["Degraded", at(13, 15)],
      },
    });
    expect(stateOf(data)).toBe("Down");
    expect(markOf(data)).toEqual(["that depend on it report degraded performance.", "Degraded"]);
  });

  test("takes in each platform whose trouble reaches a provider, and no other one", () => {
    const reaching = sample({
      trouble: {
        "cloudflare/network": ["Degraded", at(13, 10)],
        "aws/us-east-1": ["Down", at(13, 10)],
        "aws/us-west-2": ["Down", at(13, 10)],
        "anthropic/claude-api": ["Degraded", at(13, 15)],
      },
    });
    expect(board(reaching).headline.lead).toContain("Cloudflare");
    expect(stateOf(reaching)).toBe("Down");
    const apart = sample({
      trouble: {
        "cloudflare/network": ["Down", at(13, 10)],
        "openai/dots": ["Degraded", at(13, 15)],
      },
    });
    expect(stateOf(apart)).toBe("Degraded");
  });
});

describe("A status page lists none of its provider's components", () => {
  const data = listing("claude");

  test("the row says so, and the sentences speak of the other providers alone", () => {
    expect(rowOf(data, "anthropic")).toMatchObject({
      state: "Not listed",
      change: "",
      quartersLabel: "Last 24 hours in 15-minute steps: not listed.",
      panel: { hint: "Anthropic, not listed. Shows what it runs on." },
    });
    expect(headlineOf(data)).toBe("Seven of eight providers report normal operation.");
    expect(overviewOf(data)).toBe(
      "OpenAI, Google Gemini, SpaceXSI, DeepSeek, Cohere, Perplexity and Meta report normal operation.",
    );
    expect(markOf(data)).toEqual(["providers report normal operation.", "Operational"]);
    expect(board(data).issues).toBe("No provider reports an issue.");
  });

  test("the counts have a place for it", () => {
    expect(board(data).counts.map(({ state, count }) => `${state} ${String(count)}`)).toEqual([
      "Operational 7",
      "Degraded 0",
      "Down 0",
      "Unknown 0",
      "Not listed 1",
    ]);
  });

  test("the headline has the mark when no provider is left to name", () => {
    const providers = data.catalog.providers.filter(({ id }) => id === "anthropic");
    const alone = { ...data, catalog: { ...data.catalog, providers } };
    expect(headlineOf(alone)).toBe("No provider reports normal operation.");
    expect(markOf(alone)).toEqual(["reports normal operation.", "Not listed"]);
  });
});

describe("A status page goes quiet", () => {
  test("its provider reads Unknown, with the age of the last reading", () => {
    expect(markOf(STALE)).toEqual(["DeepSeek’s latest reading is 22 minutes old.", "Unknown"]);
    expect(board(STALE).issues).toBe(
      "No provider reports an issue. One provider has no reading from the last 15 minutes.",
    );
    expect(rowOf(STALE, "deepseek")).toMatchObject({
      state: "Unknown",
      change: "Last reading 22 min ago",
      quartersLabel: "Last 24 hours in 15-minute steps: no reading since 1:09 PM.",
    });
  });

  test("a long silence has its age in minutes, and in days on the row", () => {
    const data = sample({ silent: { deepseek: at(-60) } });
    expect(markOf(data)).toEqual(["DeepSeek’s latest reading is 4,412 minutes old.", "Unknown"]);
    expect(rowOf(data, "deepseek").change).toBe("Last reading 3 d 1 h ago");
  });

  test.each([
    ["one feed, beside others that are fresh", { "aws-us-east-1": at(13, 9, 30) }],
    [
      "every feed, one of them last",
      {
        "aws-us-east-1": at(13),
        "aws-us-east-1-ec2": at(13, 5),
        "aws-us-west-2": at(11),
        "aws-us-west-2-ec2": at(13, 9, 30),
      },
    ],
  ])("its platform reads Unknown, with the age of the last reading: %s", (_, silent) => {
    expect(platformOf(sample({ silent }), "aws")).toMatchObject({
      stateText: "Unknown",
      lastReading: "Last reading 22 min ago",
      panel: { hint: "AWS, unknown. Last reading 22 min ago. Shows which providers run on it." },
    });
  });

  test("a platform without any reading has no age, and neither has one that reports trouble", () => {
    const fresh = Object.entries(QUIET.readings).filter(([url]) => !url.includes("aws.amazon.com"));
    expect(platformOf({ ...QUIET, readings: Object.fromEntries(fresh) }, "aws")).toMatchObject({
      stateText: "Unknown",
      lastReading: "",
      panel: { hint: "AWS, unknown. Shows which providers run on it." },
    });
    const data = sample({
      trouble: { "aws/us-west-2": ["Degraded", at(13, 10)] },
      silent: { "aws-us-east-1": at(13, 9, 30) },
    });
    expect(platformOf(data, "aws")).toMatchObject({
      stateText: "Degraded since 1:10 PM",
      lastReading: "",
    });
  });

  test("each provider has the age of its own reading", () => {
    const data = sample({ silent: { deepseek: at(13, 9, 30), meta: at(13) } });
    expect(overviewOf(data)).toMatch(
      /^DeepSeek’s latest reading is 22 minutes old\. Meta’s latest reading is 32 minutes old\. OpenAI, /,
    );
  });
});

/** A letter for each poll of the last day, the latest one at 1:30 PM. */
test.each([
  ["with a reading every 15 minutes", "o--".repeat(97) + "o", "operational throughout."],
  ["that begin at 12:35 PM", "-".repeat(280) + "o".repeat(12), "operational since 12:35 PM."],
  [
    "that stop for 20 minutes",
    "o".repeat(267) + "---" + "o".repeat(22),
    "operational since 11:45 AM.",
  ],
  ["after a page without news", "u".repeat(280) + "o".repeat(12), "operational since 12:35 PM."],
])("the strip counts from the readings: %s", (_, openai, said) => {
  const data = sample({ more: { slots: { ...QUIET.slots, states: { openai } } } });
  expect(rowOf(data, "openai").quartersLabel).toBe(`Last 24 hours in 15-minute steps: ${said}`);
});

test("only an open incident dates trouble", () => {
  const data = sample({ trouble: { "openai/api": ["Degraded", at(13, 5)] } });
  const closedAt = at(13, 10).toISOString();
  const incidents = data.incidents.map((incident) => ({ ...incident, closedAt }));
  expect(rowOf({ ...data, incidents, changed: { openai: closedAt } }, "openai")).toMatchObject({
    state: "Degraded",
    change: "",
    quartersLabel: "Last 24 hours in 15-minute steps: degraded.",
  });
});

test("trouble that has ended shows in the day, with the time it ended", () => {
  const { slots } = QUIET;
  const openai = `${"o".repeat(200)}${"d".repeat(60)}${"o".repeat(32)}`;
  const data = sample({
    more: {
      slots: { ...slots, states: { ...slots.states, openai } },
      ended: { openai: at(10, 55).toISOString() },
    },
  });
  expect(rowOf(data, "openai")).toMatchObject({
    state: "Operational",
    change: "Changed 10:55 AM today",
    quartersLabel: "Last 24 hours in 15-minute steps: operational since 10:55 AM.",
    availability: "79.16%",
  });
});

test("trouble that has lasted for more than a day goes back to its incident", () => {
  const data = sample({ trouble: { "openai/chatgpt": ["Degraded", at(-30)] } });
  expect(rowOf(data, "openai")).toMatchObject({
    change: "Changed Dec 15, 6:00 PM",
    quartersLabel: "Last 24 hours in 15-minute steps: degraded since Dec 15, 6:00 PM.",
    availability: "0.00%",
    probe: { troubledFrom: 0 },
  });
});

describe("The probe beside a provider", () => {
  const challenge = { status: 403, headers: { "cf-mitigated": "challenge" } };

  test("draws a public address and one that asks for a sign-in", () => {
    const data = sample({ answers: { "openai/api": { status: 401, headers: {} } } });
    expect(rowOf(data, "openai").probe).toHaveProperty("nominal");
  });

  test("gives its result in a word when the address is limited or down", () => {
    const data = sample({ answers: { "openai/api": challenge, "cohere/command": null } });
    expect(rowOf(data, "openai").probe).toEqual({ word: "Restricted" });
    expect(rowOf(data, "cohere")).toMatchObject({ state: "Operational", probe: { word: "Down" } });
    expect(rowOf(data, "meta").probe).toEqual({ word: "Restricted" });
  });

  test("is empty without a product to draw or without a response", () => {
    const { slots, catalog } = QUIET;
    const providers = catalog.providers.map(({ id, name, code, products }) => ({
      id,
      name,
      code,
      products,
    }));
    expect(rowOf({ ...QUIET, catalog: { ...catalog, providers } }, "openai").probe).toBeNull();
    const data = sample({ more: { slots: { ...slots, responses: {} } } });
    expect(rowOf(data, "openai").probe).toBeNull();
  });
});

test("a platform that products use for several things says who uses it for what", () => {
  expect(platformOf(QUIET, "workos")).toMatchObject({
    stateText: "Operational",
    providers: [{ code: "OA" }, { code: "AN" }],
    panel: {
      hint: "WorkOS, operational. Shows which providers use it.",
      text: "OpenAI uses it for directory sync. Anthropic uses it for single sign-on.",
    },
  });
});

test("a platform that no provider runs on says that", () => {
  const providers = SEED_CATALOG.providers.filter(({ id }) => id === "deepseek");
  const catalog = { ...SEED_CATALOG, providers };
  expect(platformOf({ ...QUIET, catalog }, "azure")?.panel.text).toBe(
    "No provider on this board runs on it.",
  );
});

test("a board without any data shows every provider as Unknown", () => {
  const empty: PageData = {
    ...QUIET,
    polledAt: null,
    readings: {},
    slots: { since: at(13, 15 - 24 * 60).toISOString(), states: {}, responses: {} },
    probes: {},
    hours: {},
    days: [],
    incidents: [],
  };
  const { counts, timeline } = board(empty);
  expect(counts.map(({ count }) => count)).toEqual([0, 0, 0, 8]);
  expect(overviewOf(empty)).toBe("");
  expect(markOf(empty)).toEqual(["reports normal operation.", "Unknown"]);
  expect(timeline).toBeNull();
  expect(rowOf(empty, "openai")).toMatchObject({
    change: "",
    quartersLabel: "Last 24 hours in 15-minute steps: no reading.",
    availability: "No data",
    probe: null,
  });
});
