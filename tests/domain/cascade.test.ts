import { describe, expect, test } from "vitest";
import { readBoard } from "../../src/domain/board.ts";
import type { Catalog, Tracked } from "../../src/domain/catalog.ts";
import { cascades } from "../../src/domain/cascade.ts";
import { SEED_CATALOG } from "../../src/seed-catalog.ts";
import { capture, edited, googleIncident } from "./feeds/captures.ts";
import { FEED, NOW, pollsWith, withComponents } from "./polls.ts";

const board = (answers: Record<string, string> = {}) =>
  readBoard(SEED_CATALOG, { polls: pollsWith(answers), probes: new Map() }, NOW);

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
      ["google-cloud/us-central1", ">= 14 mapped services"],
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
      "perplexity/perplexity",
      "perplexity/agent-api",
    ];
    expect(cascades).toEqual([
      {
        cause: "azure/non-regional",
        state: "Degraded",
        dependents: onAzure,
        atRisk: onAzure,
        reach: ">= 7 mapped services",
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
    const { platforms, cascades } = readBoard(SEED_CATALOG, { polls, probes: new Map() }, NOW);
    expect(platforms.get("azure")).toBe("Unknown");
    expect(cascades).toEqual([]);
  });

  test.each([
    [
      "sso",
      "5ns7gvd8lhw9",
      ["anthropic/claude-api", "anthropic/claude-ai", "spacexsi/grok", "spacexsi/api"],
      "4 mapped services",
    ],
    [
      "directory-sync",
      "403ts209pj59",
      [
        "openai/chatgpt",
        "anthropic/claude-api",
        "anthropic/claude-ai",
        "spacexsi/grok",
        "spacexsi/api",
      ],
      "5 mapped services",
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
