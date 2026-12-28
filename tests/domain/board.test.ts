import { describe, expect, test } from "vitest";
import { readBoard, type Board } from "../../src/domain/board.ts";
import type { Probe } from "../../src/domain/probes.ts";
import { SEED_CATALOG } from "../../src/seed-catalog.ts";
import { capture } from "./feeds/captures.ts";
import { FEED, NOW, pollsWith, withComponents } from "./polls.ts";

const OUTCOMES: readonly Probe[] = [
  null,
  { status: 200, headers: {} },
  { status: 401, headers: {} },
  { status: 403, headers: {} },
  { status: 403, headers: { "cf-mitigated": "challenge" } },
  { status: 503, headers: {} },
];

/** Every run of up to three probes, and an outage that lasts. */
const HISTORIES: readonly (readonly Probe[])[] = [
  ...[0, 1, 2].reduce<(readonly Probe[])[]>(
    (histories) => [
      [],
      ...histories.flatMap((history) => OUTCOMES.map((probe) => [...history, probe])),
    ],
    [[]],
  ),
  Array.from({ length: 10 }, () => null),
];

const PRODUCTS = SEED_CATALOG.providers.flatMap(({ id, products }) =>
  products.map((product) => `${id}/${product.id}`),
);
const probedWith = (results: readonly Probe[]) =>
  new Map(PRODUCTS.map((id) => [id, { at: NOW, results }]));

/** The board with its probe results blanked out, and everything else as it is. */
const withoutProbes = (board: Board) => ({
  ...board,
  products: [...board.products].map(([id, reading]) => [id, { ...reading, probe: null }]),
});

describe("Trust", () => {
  const situations = {
    quiet: pollsWith(),
    "an outage at Anthropic": pollsWith({
      [FEED.claude]: capture("statuspage/claude-outage.json"),
    }),
    "an incident at SpaceXSI": pollsWith({
      [FEED.spacexsi]: capture("spacexsi/one-active-incident.xml"),
    }),
    "an event at Azure": pollsWith({ [FEED.azure]: capture("azure/storage-outage.xml") }),
    "an event at Azure without a name": pollsWith({
      [FEED.azure]: capture("azure/dns-outage.xml"),
    }),
    "no reading at all": new Map(),
  };

  test("the histories cover every order of every outcome", () => {
    expect(HISTORIES).toHaveLength(1 + 6 + 36 + 216 + 1);
  });

  test.each(Object.entries(situations))(
    "the official page alone sets each state: %s",
    (_, polls) => {
      const official = withoutProbes(readBoard(SEED_CATALOG, { polls, probes: new Map() }, NOW));
      expect(official.products).toHaveLength(PRODUCTS.length);
      for (const history of HISTORIES) {
        const board = readBoard(SEED_CATALOG, { polls, probes: probedWith(history) }, NOW);
        expect(withoutProbes(board)).toEqual(official);
      }
    },
  );

  test("the situations above show a product in every state", () => {
    const states = Object.values(situations).flatMap((polls) =>
      [...readBoard(SEED_CATALOG, { polls, probes: new Map() }, NOW).products.values()].map(
        ({ state }) => state,
      ),
    );
    expect(new Set(states)).toEqual(
      new Set(["Operational", "Degraded", "Down", "Unknown", "Not listed"]),
    );
  });
});

test("a provider shows the worst state among its products", () => {
  const polls = pollsWith({ [FEED.claude]: capture("statuspage/claude-outage.json") });
  const { providers, products, platforms } = readBoard(
    SEED_CATALOG,
    { polls, probes: new Map() },
    NOW,
  );
  const claude = [...products].filter(([id]) => id.startsWith("anthropic/"));
  expect(claude.map(([, { state }]) => state)).toContain("Down");
  expect(providers.get("anthropic")).toBe("Down");
  expect(providers.get("openai")).toBe("Operational");
  expect([...providers.keys()]).toEqual(SEED_CATALOG.providers.map(({ id }) => id));
  expect([...platforms.keys()].filter((id) => providers.has(id))).toEqual([]);
});

describe("Side by side", () => {
  const down: readonly Probe[] = [null, null, null];
  const board = readBoard(SEED_CATALOG, { polls: pollsWith(), probes: probedWith(down) }, NOW);

  test("probes that say Down stand beside a page that reports normal operation", () => {
    expect(board.products.get("openai/chatgpt")).toMatchObject({
      state: "Operational",
      probe: "Down",
    });
  });

  test("a product its page doesn't list reads Not listed, with its probe result beside it", () => {
    const polls = pollsWith({
      [FEED.perplexity]: capture("statuspage/cohere-components.json"),
    });
    const { products } = readBoard(SEED_CATALOG, { polls, probes: probedWith(down) }, NOW);
    expect(products.get("perplexity/perplexity")).toMatchObject({
      state: "Not listed",
      probe: "Down",
    });
  });

  test("a product with limited public access reads Restricted without a probe", () => {
    const { products } = readBoard(SEED_CATALOG, { polls: pollsWith(), probes: new Map() }, NOW);
    const restricted = [...products].filter(([, { probe }]) => probe === "Restricted");
    expect(restricted.map(([reference]) => reference)).toEqual(["meta/model-api", "meta/muse"]);
  });

  test("each product shows what the page says about its components", () => {
    const polls = pollsWith({
      [FEED.perplexity]: withComponents("statuspage/perplexity-components.json", {
        "01KZSFD424NN3EYBS78TMVWNEK": "major_outage",
      }),
    });
    const { products } = readBoard(SEED_CATALOG, { polls, probes: new Map() }, NOW);
    expect(products.get("perplexity/perplexity")).toMatchObject({
      state: "Degraded",
      components: [
        { name: "Website", state: "Operational" },
        { name: "App", state: "Down" },
      ],
    });
    expect(products.get("meta/muse")?.components).toEqual([]);
  });

  test("each product shows its own probes", () => {
    const probes = new Map([["openai/api", { at: NOW, results: down }]]);
    const { products } = readBoard(SEED_CATALOG, { polls: pollsWith(), probes }, NOW);
    const probed = [...products].filter(([, { probe }]) => probe === "Down");
    expect(probed.map(([reference]) => reference)).toEqual(["openai/api"]);
  });

  test("the platforms stand apart from the products, each with its parts", () => {
    const references = SEED_CATALOG.platforms.flatMap(({ id, parts }) => [
      id,
      ...parts.map((part) => `${id}/${part.id}`),
    ]);
    expect(new Set(board.platforms.keys())).toEqual(new Set(references));
    expect([...board.products.keys()]).toEqual(PRODUCTS);
  });

  test("a product shows the state of each platform or part it depends on", () => {
    const polls = pollsWith({
      [FEED.azure]: capture("azure/storage-outage.xml"),
      [FEED.workos]: withComponents("statuspage/workos-all-clear.json", {
        "403ts209pj59": "major_outage",
      }),
    });
    const { products } = readBoard(SEED_CATALOG, { polls, probes: new Map() }, NOW);
    expect(products.get("openai/chatgpt")?.dependsOn).toEqual([
      { name: "azure", state: "Degraded" },
      { name: "aws", state: "Operational" },
      { name: "google-cloud", state: "Operational" },
      { name: "oracle-cloud", state: "Operational" },
      { name: "cloudflare", state: "Operational" },
      { name: "workos/directory-sync", state: "Down" },
    ]);
  });

  test("a dependency shows its own state, and one without a status page is unknown", () => {
    const { products } = readBoard(
      SEED_CATALOG,
      {
        polls: pollsWith({
          [FEED.openai]: withComponents("statuspage/openai-components.json", {
            "01JMXBNJXGV1T5GT2M9XA83XNG": "full_outage",
          }),
        }),
        probes: new Map(),
      },
      NOW,
    );
    expect(products.get("openai/dots")?.dependsOn).toEqual([
      { name: "openai/chatgpt", state: "Down" },
    ]);
    expect(products.get("meta/muse")?.dependsOn).toEqual([{ name: "WhatsApp", state: "Unknown" }]);
  });
});
