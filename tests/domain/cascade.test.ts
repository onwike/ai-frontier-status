import { describe, expect, test } from "vitest";
import { readBoard } from "../../src/domain/board.ts";
import type { Catalog, Tracked } from "../../src/domain/catalog.ts";
import { cascades, flaggedCascades, lastCascade, type Incident } from "../../src/domain/cascade.ts";
import { officialStates } from "../../src/domain/official.ts";
import { SEED_CATALOG } from "../../src/seed-catalog.ts";
import { capture, edited, googleIncident } from "./feeds/captures.ts";
import { FEED, NOW, pollsWith, withComponents } from "./polls.ts";

const boardOf = (polls: ReturnType<typeof pollsWith>) => ({
  ...readBoard(SEED_CATALOG, { polls, probes: new Map() }, NOW),
  cascades: cascades(SEED_CATALOG, officialStates(SEED_CATALOG, polls, NOW)),
});
const board = (answers: Record<string, string> = {}) => boardOf(pollsWith(answers));

const DEPEND_ON_CLOUDFLARE = [
  "openai/chatgpt",
  "openai/api",
  "anthropic/claude-api",
  "anthropic/claude-ai",
  "anthropic/claude-code",
  "spacexsi/grok",
  "spacexsi/api",
  "perplexity/perplexity",
  "perplexity/agent-api",
];

describe("Cascades", () => {
  test("a cascade starts only at a part that a product depends on", () => {
    const body = capture("statuspage/cloudflare-minor-headline.json");
    expect(JSON.parse(body)).toMatchObject({ status: { indicator: "minor" } });
    expect(board({ [FEED.cloudflare]: body }).cascades).toEqual([]);
    const network = withComponents("statuspage/cloudflare-minor-headline.json", {
      "4n0gb0kh02gf": "degraded_performance",
    });
    const causes = board({ [FEED.cloudflare]: network }).cascades.map(({ cause }) => cause);
    expect(causes).toEqual(["cloudflare/network"]);
  });

  test("Cloudflare's global outage puts every product that depends on it at risk", () => {
    const outage = board({
      [FEED.cloudflare]: capture("statuspage/cloudflare-global-outage.json"),
    });
    expect(outage.cascades).toEqual([
      {
        cause: "cloudflare/network",
        state: "Down",
        dependents: DEPEND_ON_CLOUDFLARE,
        atRisk: DEPEND_ON_CLOUDFLARE,
        reach: ">= 9 mapped services",
      },
    ]);
    const marked = [...outage.products].filter(([, { atRiskFrom }]) => atRiskFrom.length > 0);
    expect(marked.map(([reference]) => reference)).toEqual(DEPEND_ON_CLOUDFLARE);
  });

  test("degraded performance in Cloudflare's network is enough to start one", () => {
    const body = withComponents("statuspage/cloudflare-minor-headline.json", {
      "4n0gb0kh02gf": "degraded_performance",
    });
    expect(board({ [FEED.cloudflare]: body }).cascades).toEqual([
      {
        cause: "cloudflare/network",
        state: "Degraded",
        dependents: DEPEND_ON_CLOUDFLARE,
        atRisk: DEPEND_ON_CLOUDFLARE,
        reach: ">= 9 mapped services",
      },
    ]);
  });

  test("a product that is in trouble itself still counts as a dependent, but not as at risk", () => {
    const { cascades } = board({
      [FEED.cloudflare]: withComponents("statuspage/cloudflare-minor-headline.json", {
        "4n0gb0kh02gf": "degraded_performance",
      }),
      [FEED.openai]: withComponents("statuspage/openai-components.json", {
        "01JMXBNJXGV1T5GT2M9XA83XNG": "full_outage",
      }),
    });
    const [network] = cascades;
    expect(network?.dependents).toEqual(DEPEND_ON_CLOUDFLARE);
    expect(network?.atRisk).toEqual(DEPEND_ON_CLOUDFLARE.filter((one) => one !== "openai/chatgpt"));
  });

  test("a ChatGPT outage marks dots at risk and changes nothing for the OpenAI API", () => {
    const { products, cascades } = board({
      [FEED.openai]: withComponents("statuspage/openai-components.json", {
        "01JMXBNJXGV1T5GT2M9XA83XNG": "full_outage",
      }),
    });
    expect(products.get("openai/chatgpt")).toMatchObject({ state: "Down", atRiskFrom: [] });
    expect(products.get("openai/dots")).toMatchObject({
      state: "Operational",
      atRiskFrom: ["openai/chatgpt"],
    });
    expect(products.get("openai/api")).toMatchObject({ state: "Operational", atRiskFrom: [] });
    expect(cascades.map(({ reach }) => reach)).toEqual([">= 1 mapped service"]);
  });

  test("degraded performance in ChatGPT is enough to mark dots", () => {
    const { products } = board({
      [FEED.openai]: withComponents("statuspage/openai-components.json", {
        "01JMXBNJXGV1T5GT2M9XA83XNG": "partial_outage",
      }),
    });
    expect(products.get("openai/chatgpt")?.state).toBe("Degraded");
    expect(products.get("openai/dots")?.atRiskFrom).toEqual(["openai/chatgpt"]);
  });

  test("an outage of the OpenAI API marks no product, dots included", () => {
    const { products, cascades } = board({
      [FEED.openai]: withComponents("statuspage/openai-components.json", {
        "01JP8CD9JR3HR6Y7G4Q75N4DVW": "full_outage",
        "01JMXBRMFE6N2NNT7DG6XZQ6PW": "full_outage",
      }),
    });
    expect(products.get("openai/api")?.state).toBe("Down");
    expect(cascades).toEqual([]);
  });

  test("a product is at risk only while its own status page reports normal operation", () => {
    const { products, cascades } = board({
      [FEED.claude]: capture("statuspage/claude-outage.json"),
      [FEED.googleCloud]: googleIncident({ currently_affected_locations: [{ id: "us-central1" }] }),
      [FEED.openai]: withComponents("statuspage/openai-components.json", {
        "01JMXBNJXGV1T5GT2M9XA83XNG": "full_outage",
        "01M3Q6NERHVE2WPPAQRHBAC6XB": null,
      }),
    });
    expect(products.get("cohere/command")).toMatchObject({
      state: "Operational",
      atRiskFrom: ["google-cloud/us-central1"],
    });
    expect(products.get("anthropic/claude-code")).toMatchObject({ state: "Down", atRiskFrom: [] });
    expect(products.get("google/gemini-api")).toMatchObject({ state: "Unknown", atRiskFrom: [] });
    expect(products.get("openai/dots")).toMatchObject({ state: "Not listed", atRiskFrom: [] });
    expect(cascades.map(({ cause, reach }) => [cause, reach])).toEqual([
      ["google-cloud/us-central1", ">= 12 mapped services"],
      ["openai/chatgpt", ">= 1 mapped service"],
    ]);
  });

  test("a product at risk passes nothing on to the products that depend on it", () => {
    const { products } = board({
      [FEED.azure]: capture("azure/storage-outage.xml"),
    });
    expect(products.get("openai/chatgpt")?.atRiskFrom).toEqual([
      "azure/east-us-2",
      "azure/south-central-us",
      "azure/west-europe",
      "azure/non-regional",
    ]);
    expect(products.get("openai/dots")?.atRiskFrom).toEqual([]);
  });

  test.each([
    ["in its non-regional services", "azure/non-regional-event.xml"],
    ["that names neither a service nor a region", "azure/dns-outage.xml"],
  ])("an Azure event %s starts one", (_, path) => {
    const { cascades } = board({ [FEED.azure]: capture(path) });
    const onAzure = [
      "openai/chatgpt",
      "openai/api",
      "anthropic/claude-api",
      "anthropic/claude-ai",
      "anthropic/claude-code",
    ];
    expect(cascades).toEqual([
      {
        cause: "azure/non-regional",
        state: "Degraded",
        dependents: onAzure,
        atRisk: onAzure,
        reach: ">= 5 mapped services",
      },
    ]);
  });

  test("trouble in a region the catalog doesn't track starts none", () => {
    const elsewhere = capture("google-cloud/open-incident.json");
    expect(elsewhere).toContain('"id":"europe-west2"');
    expect(board({ [FEED.googleCloud]: elsewhere }).cascades).toEqual([]);
  });

  test("a platform whose state is unknown starts none", () => {
    const polls = pollsWith();
    polls.delete(FEED.azure);
    const { platforms, cascades } = boardOf(polls);
    expect(platforms.get("azure")).toBe("Unknown");
    expect(cascades).toEqual([]);
  });

  test.each([
    ["sso", "5ns7gvd8lhw9", ["anthropic/claude-api", "anthropic/claude-ai"], "2 mapped services"],
    [
      "directory-sync",
      "403ts209pj59",
      ["openai/chatgpt", "anthropic/claude-api", "anthropic/claude-ai"],
      "3 mapped services",
    ],
  ])(
    "WorkOS's %s puts at risk the products that use it, and no other",
    (part, id, atRisk, reach) => {
      const { cascades } = board({
        [FEED.workos]: withComponents("statuspage/workos-all-clear.json", {
          [id]: "degraded_performance",
        }),
      });
      expect(cascades).toEqual([
        {
          cause: `workos/${part}`,
          state: "Degraded",
          dependents: atRisk,
          atRisk,
          reach: `>= ${reach}`,
        },
      ]);
    },
  );

  test("trouble that no product depends on starts none", () => {
    const { products, cascades } = board({
      [FEED.meta]: edited("meta/all-clear.json", "operational", "outage"),
    });
    expect(products.get("meta/model-api")?.state).toBe("Down");
    expect(cascades).toEqual([]);
  });
});

describe("What a dependency names", () => {
  const evidence = { url: "https://example.com", checked: "2026-12-26" };
  const entry = (id: string): Tracked => ({ id, name: id, page: "none", components: [] });
  const product = (id: string) => ({ ...entry(id), kind: "Consumer app" });
  const catalog: Catalog = {
    pages: {},
    providers: [
      {
        id: "lab",
        name: "Lab",
        code: "LB",
        drawn: "chat",
        products: [
          { ...product("chat"), dependsOn: [] },
          { ...product("chat-work"), dependsOn: [] },
          { ...product("pocket"), dependsOn: [{ on: ["lab/chat"], evidence }] },
          {
            ...product("agent"),
            dependsOn: [
              { on: ["cloud"], evidence },
              { on: ["edge"], evidence },
            ],
          },
        ],
      },
    ],
    platforms: ["cloud", "big-cloud", "edge"].map((id) => ({
      id,
      name: id,
      code: id,
      parts: [entry("east")],
    })),
  };
  const working = ["chat", "chat-work", "pocket", "agent"].map(
    (id) => [`lab/${id}`, "Operational"] as const,
  );
  const atRisk = (...down: string[]) =>
    cascades(
      catalog,
      new Map([...working, ...down.map((reference) => [reference, "Down"] as const)]),
    ).map(({ cause, atRisk }) => [cause, ...atRisk]);

  test("each thing that a product depends on can put it at risk", () => {
    expect(atRisk("cloud/east", "edge/east")).toEqual([
      ["cloud/east", "lab/agent"],
      ["edge/east", "lab/agent"],
    ]);
    const { products } = readBoard(catalog, { polls: new Map(), probes: new Map() }, NOW);
    const names = products.get("lab/agent")?.dependsOn.map(({ name }) => name);
    expect(names).toEqual(["cloud", "edge"]);
  });

  test("a dependency on chat doesn't cover chat-work, and one on cloud doesn't cover big-cloud", () => {
    expect(atRisk("lab/chat")).toEqual([["lab/chat", "lab/pocket"]]);
    expect(atRisk("lab/chat-work", "big-cloud/east")).toEqual([]);
  });
});

describe("Flagged cascades", () => {
  const at = (minute: number) => new Date(NOW.getTime() + minute * 60_000).toISOString();
  const incident = (reference: string, opened: number, closed: number | null): Incident => ({
    reference,
    openedAt: at(opened),
    closedAt: closed === null ? null : at(closed),
  });
  const flagged = (...incidents: Incident[]) =>
    flaggedCascades(SEED_CATALOG, incidents).map(({ cause, providers }) => [
      cause.reference,
      cause.openedAt,
      providers,
    ]);
  const cloudflare = (opened: number, closed: number | null) => [
    incident("cloudflare", opened, closed),
    incident("cloudflare/network", opened, closed),
  ];

  test("name the platform and every provider in trouble that depends on the part in trouble", () => {
    expect(
      flagged(
        ...cloudflare(0, 30),
        incident("spacexsi/grok", 10, 20),
        incident("openai/chatgpt", 5, 60),
        incident("openai/api", -5, 40),
        incident("cohere/embed", 5, 20),
      ),
    ).toEqual([["cloudflare", at(0), ["openai", "spacexsi"]]]);
  });

  test("need trouble at the same time", () => {
    expect(flagged(...cloudflare(0, 30), incident("openai/api", 30, null))).toEqual([]);
    expect(flagged(...cloudflare(0, 30), incident("openai/api", -10, 0))).toEqual([]);
    expect(flagged(...cloudflare(0, 30), incident("openai/api", 29, null))).toHaveLength(1);
    expect(flagged(...cloudflare(0, null), incident("openai/api", 900, null))).toHaveLength(1);
  });

  test("need it while the platform's incident and that of its part both last", () => {
    const platform = [
      incident("cloudflare/network", 0, null),
      incident("cloudflare", 0, 30),
      incident("cloudflare", 900, 930),
    ];
    expect(flagged(...platform, incident("openai/api", 60, 90))).toEqual([]);
    expect(flagged(...platform, incident("openai/api", 60, 910))).toEqual([
      ["cloudflare", at(900), ["openai"]],
    ]);
    const workos = [incident("workos", 0, 90), incident("workos/directory-sync", 0, 30)];
    expect(flagged(...workos, incident("openai/chatgpt", 60, 70))).toEqual([]);
  });

  test("need a product that depends on the part itself", () => {
    const workos = (part: string) =>
      flagged(
        incident("workos", 0, 30),
        incident(`workos/${part}`, 0, 30),
        incident("openai/chatgpt", 0, 30),
      );
    expect(workos("sso")).toEqual([]);
    expect(workos("directory-sync")).toEqual([["workos", at(0), ["openai"]]]);
  });

  test("start at a platform, and each of its incidents makes one", () => {
    const products = [incident("openai/chatgpt", 0, 90), incident("openai/dots", 0, 90)];
    expect(flagged(incident("openai", 0, 90), ...products)).toEqual([]);
    expect(flagged(...cloudflare(40, 50), ...cloudflare(0, 30), ...products)).toEqual([
      ["cloudflare", at(40), ["openai"]],
      ["cloudflare", at(0), ["openai"]],
    ]);
    expect(
      flagged(...cloudflare(40, 50), ...cloudflare(0, 30), incident("openai/api", 42, 45)),
    ).toEqual([["cloudflare", at(40), ["openai"]]]);
  });

  describe("the last one on record", () => {
    /** Whom it names, and when the trouble of each began. */
    const last = (...incidents: (Incident & { worst?: "Down" })[]) => {
      const rated = incidents.map((one) => ({ worst: "Degraded" as const, ...one }));
      const cascade = lastCascade(SEED_CATALOG, rated);
      const named = cascade && [cascade.platform, ...cascade.providers];
      return named?.map(({ reference, openedAt }) => [reference, openedAt]) ?? null;
    };
    const openai = (opened: number, closed: number | null) => [
      incident("openai", opened, closed),
      incident("openai/chatgpt", opened, closed),
    ];
    const spacexsi = (opened: number, closed: number) => [
      incident("spacexsi", opened, closed),
      incident("spacexsi/grok", opened, closed),
    ];
    const first = [...cloudflare(0, 30), ...openai(5, 40)];
    const FIRST = [
      ["cloudflare", at(0)],
      ["openai", at(5)],
    ];

    test("is the newest, with the platform and the providers that followed it", () => {
      const second = [...cloudflare(900, 960), ...spacexsi(910, 920), ...openai(905, 990)];
      const SECOND = [
        ["cloudflare", at(900)],
        ["openai", at(905)],
        ["spacexsi", at(910)],
      ];
      expect(last(...first)).toEqual(FIRST);
      expect(last(...first, ...second)).toEqual(SECOND);
      expect(last(...second, ...first)).toEqual(SECOND);
    });

    test("is over at the platform and at every provider", () => {
      expect(last(...first, ...cloudflare(900, null), ...openai(905, 930))).toEqual(FIRST);
      expect(last(...first, ...cloudflare(900, 930), ...openai(905, null))).toEqual(FIRST);
      expect(last(...cloudflare(0, 30), ...openai(5, null))).toBeNull();
    });

    test("names a provider whose trouble began with the platform's or up to an hour later", () => {
      const following = (minute: number) =>
        last(...cloudflare(0, 90), ...openai(minute, 100))?.slice(1);
      expect(following(0)).toEqual([["openai", at(0)]]);
      expect(following(60)).toEqual([["openai", at(60)]]);
      expect(following(-1)).toBeUndefined();
      expect(following(61)).toBeUndefined();
      expect(last(...first, ...cloudflare(900, 960), ...openai(890, 960))).toEqual(FIRST);
    });

    test("takes the first trouble that began while the platform was in trouble", () => {
      expect(last(...cloudflare(0, 30), ...openai(20, 40), ...openai(5, 10))).toEqual(FIRST);
      expect(last(...cloudflare(0, 30), ...openai(-5, 10), ...openai(40, 50))).toBeNull();
    });

    test("goes by the products that depend on the part in trouble", () => {
      const workos = [incident("workos", 0, 60), incident("workos/directory-sync", 0, 60)];
      const before = [incident("openai", -10, 5), incident("openai/chatgpt", -10, 5)];
      const api = (opened: number, closed: number) => [
        incident("openai", opened, closed),
        incident("openai/api", opened, closed),
      ];
      expect(last(...workos, ...before, ...api(20, 30))).toBeNull();
      expect(last(...workos, ...api(5, 20), ...openai(40, 50))).toEqual([
        ["workos", at(0)],
        ["openai", at(40)],
      ]);
    });

    test("leaves out a provider that was down", () => {
      const down = openai(5, 40).map((one) => ({ ...one, worst: "Down" as const }));
      expect(last(...cloudflare(0, 30), ...down)).toBeNull();
      expect(last(...cloudflare(0, 30), ...down, ...spacexsi(10, 20))).toEqual([
        ["cloudflare", at(0)],
        ["spacexsi", at(10)],
      ]);
    });

    test("isn't there while none is on record", () => {
      expect(last()).toBeNull();
      expect(last(...cloudflare(0, 30))).toBeNull();
    });
  });
});
