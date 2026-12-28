import { describe, expect, test } from "vitest";
import type { Dependency, Evidence, Tracked } from "../src/domain/catalog.ts";
import { MOVED } from "../src/pages/moved.ts";
import { pathsOf } from "../src/pages/paths.ts";
import { DEEPSEEK_HOSTING, SEED_CATALOG } from "../src/seed-catalog.ts";
import { capture, sourceOf } from "./domain/feeds/captures.ts";

const { pages, providers, platforms } = SEED_CATALOG;
const products = providers.flatMap(({ products }) => products);
const parts = platforms.flatMap(({ parts }) => parts);
const tracked: Tracked[] = [...products, ...parts];
const dependencies: Dependency[] = products.flatMap(({ dependsOn }) => dependsOn);
const references = [
  ...providers.flatMap(({ id, products }) => products.map((product) => `${id}/${product.id}`)),
  ...platforms.flatMap(({ id, parts }) => [id, ...parts.map((part) => `${id}/${part.id}`)]),
];
const { products: GOOGLE_PRODUCTS } = JSON.parse(capture("google-cloud/products.json")) as {
  products: { id: string; current_title: string }[];
};
const boundComponents = tracked.flatMap(({ page, components }) =>
  components.map((component) => ({ ...component, page: component.page ?? page })),
);
const boundTo = (key: string) => boundComponents.filter(({ page }) => page === key);

const expectEvidence = ({ url, checked }: Evidence): void => {
  expect(new URL(url).protocol).toBe("https:");
  expect(new Date(checked).toISOString().slice(0, 10)).toBe(checked);
};

test("a status page keeps its incidents where its feed is", () => {
  const kept = Object.entries(pages).flatMap(([key, { feeds, history }]) =>
    history
      ? [[key, feeds.some(({ url }) => new URL(url).origin === new URL(history.url).origin)]]
      : [],
  );
  expect(kept).toEqual(
    [
      "openai",
      "claude",
      "google-cloud",
      "spacexsi",
      "cohere",
      "perplexity",
      "azure",
      "aws-us-east-1",
      "aws-us-east-1-ec2",
      "aws-us-west-2",
      "aws-us-west-2-ec2",
      "cloudflare",
      "workos",
    ].map((key) => [key, true]),
  );
});

describe("Evidence", () => {
  // Each provider's own domain.
  const DOMAINS = {
    openai: "openai.com",
    claude: "claude.com",
    "google-ai-studio": "google.com",
    "google-cloud": "google.com",
    spacexsi: "grok.com",
    deepseek: "deepseek.com",
    cohere: "cohere.com",
    perplexity: "perplexity.ai",
    meta: "meta.ai",
    azure: "microsoft.com",
    "aws-us-east-1": "amazon.com",
    "aws-us-east-1-ec2": "amazon.com",
    "aws-us-west-2": "amazon.com",
    "aws-us-west-2-ec2": "amazon.com",
    "oracle-cloud": "oracle.com",
    cloudflare: "cloudflare.com",
    workos: "workos.com",
  };

  test.each(Object.entries(DOMAINS))(
    "the status page of %s has a dated source on the provider's own domain",
    (key, domain) => {
      const evidence = pages[key]?.namedBy;
      if (!evidence) throw new Error(`${key} has no evidence.`);
      expectEvidence(evidence);
      expect(`.${new URL(evidence.url).hostname}`).toMatch(new RegExp(`\\.${domain}$`));
    },
  );

  test("the domains above cover every status page", () => {
    expect(Object.keys(pages)).toEqual(Object.keys(DOMAINS));
    for (const { page } of [...tracked, ...boundComponents]) {
      expect(Object.keys(pages)).toContain(page);
    }
  });

  // Where each provider writes about its products.
  const DESCRIBED_ON = {
    openai: ["chatgpt.com", "openai.com"],
    anthropic: ["claude.com"],
    google: ["google.com"],
    spacexsi: ["grok.com"],
    deepseek: ["deepseek.com"],
    cohere: ["cohere.com"],
    perplexity: ["perplexity.ai"],
    meta: ["meta.ai", "fb.com"],
  };

  test.each(Object.entries(DESCRIBED_ON))(
    "each product of %s has a sentence about it, with dated pages of its provider behind that",
    (id, domains) => {
      const isDated = (evidence: Evidence[]) => {
        evidence.forEach(expectEvidence);
        const hosts = evidence.map(({ url }) => `.${new URL(url).hostname}`);
        const isOwn = (host: string) => domains.some((domain) => host.endsWith(`.${domain}`));
        return hosts.length > 0 && hosts.every(isOwn);
      };
      const own = providers.find((provider) => provider.id === id)?.products ?? [];
      expect(own).not.toEqual([]);
      const text: unknown = expect.stringMatching(/^[A-Z][^.']+\.$/);
      const evidence: unknown = expect.toSatisfy(isDated);
      for (const product of own) {
        expect(product).toMatchObject({ description: { text, evidence } });
      }
    },
  );

  test("the providers above are all there are", () => {
    expect(providers.map(({ id }) => id)).toEqual(Object.keys(DESCRIBED_ON));
  });

  test("every dependency has a dated source", () => {
    for (const { evidence } of dependencies) expectEvidence(evidence);
    const hosting = products.flatMap((product) => product.hosting ?? []);
    expect(new Set(hosting)).toEqual(new Set([DEEPSEEK_HOSTING]));
  });
});

describe("Dependencies", () => {
  // Each product and what it depends on.
  const DEPENDS_ON = {
    "openai/chatgpt": [
      "azure",
      "aws",
      "google-cloud",
      "oracle-cloud",
      "cloudflare",
      "workos/directory-sync",
    ],
    "openai/api": ["azure", "aws", "google-cloud", "oracle-cloud", "cloudflare"],
    "openai/dots": ["openai/chatgpt"],
    "anthropic/claude-api": ["cloudflare", "aws", "google-cloud", "azure", "workos"],
    "anthropic/claude-ai": ["cloudflare", "aws", "google-cloud", "azure", "workos"],
    "anthropic/claude-code": ["cloudflare", "aws", "google-cloud", "azure"],
    "google/gemini-api": ["google-cloud"],
    "google/agent-platform": ["google-cloud"],
    "spacexsi/grok": ["cloudflare", "aws", "google-cloud", "oracle-cloud"],
    "spacexsi/api": ["cloudflare", "aws", "google-cloud", "oracle-cloud"],
    "deepseek/chat": [],
    "deepseek/api": [],
    "cohere/command": ["google-cloud"],
    "cohere/embed": ["google-cloud"],
    "cohere/rerank": ["google-cloud"],
    "perplexity/perplexity": ["aws", "cloudflare"],
    "perplexity/agent-api": ["aws", "cloudflare"],
    "meta/model-api": [],
    "meta/muse": ["WhatsApp"],
  };

  test("each product has the dependencies written out above, and no others", () => {
    const named = providers.flatMap(({ id, products }) =>
      products.map((product) => [
        `${id}/${product.id}`,
        product.dependsOn.flatMap((link) => ("on" in link ? link.on : [link.text])),
      ]),
    );
    expect(Object.fromEntries(named)).toEqual(DEPENDS_ON);
  });
});

describe("Names", () => {
  test("each product has its kind", () => {
    const kinds = providers.flatMap(({ products }) =>
      products.map(({ name, kind }) => [name, kind]),
    );
    expect(kinds).toEqual([
      ["ChatGPT", "Consumer app"],
      ["API", "Developer platform"],
      ["dots", "Inside ChatGPT"],
      ["Claude API", "Developer platform"],
      ["claude.ai", "Consumer app"],
      ["Claude Code", "CLI and SDK"],
      ["Gemini API", "Developer platform"],
      ["Gemini platform", "Agent platform"],
      ["Grok", "Consumer app"],
      ["SpaceXSI API", "Developer platform"],
      ["DeepSeek Chat", "Consumer app"],
      ["DeepSeek API", "Developer platform"],
      ["Command", "Developer platform"],
      ["Embed", "Developer platform"],
      ["Rerank", "Developer platform"],
      ["Perplexity", "Consumer app"],
      ["Agent API", "Developer platform"],
      ["Meta Model API", "Developer platform"],
      ["Muse", "Personal agent"],
    ]);
  });

  test("every provider and platform has two letters of its own", () => {
    const codes = [...providers, ...platforms].map(({ code }) => code);
    expect(codes.filter((code) => !/^[A-Z]{2}$/.test(code))).toEqual([]);
    expect(new Set(codes).size).toBe(codes.length);
  });

  test("the product that stands for each provider has a probe, or limited public access", () => {
    const drawn = providers.map(({ drawn, products }) => products.find(({ id }) => id === drawn));
    expect(drawn.map((product) => product?.name)).toEqual([
      "API",
      "Claude API",
      "Gemini API",
      "SpaceXSI API",
      "DeepSeek API",
      "Command",
      "Agent API",
      "Meta Model API",
    ]);
    const unprobed = products.filter(({ probe }) => probe === undefined);
    expect(drawn.filter((product) => product && unprobed.includes(product))).toMatchObject([
      { name: "Meta Model API", restricted: true },
    ]);
  });

  test("15 products have a probe, each at an address of its own", () => {
    const probed = providers.flatMap(({ products }) =>
      products.flatMap(({ probe }) => probe ?? []),
    );
    expect(new Set(probed).size).toBe(15);
    expect([...new Set(probed.map((address) => new URL(address).hostname))]).toEqual([
      "chatgpt.com",
      "api.openai.com",
      "api.anthropic.com",
      "claude.ai",
      "generativelanguage.googleapis.com",
      "aiplatform.googleapis.com",
      "grok.com",
      "api.x.ai",
      "chat.deepseek.com",
      "api.deepseek.com",
      "api.cohere.com",
      "www.perplexity.ai",
      "api.perplexity.ai",
    ]);
  });
});

describe("References", () => {
  test("every reference in a dependency exists in the catalog", () => {
    const targets = dependencies.flatMap((dependency) => ("on" in dependency ? dependency.on : []));
    for (const target of targets) expect(references).toContain(target);
  });

  test("no two entries share one, and no entry binds a component twice", () => {
    expect(new Set(references).size).toBe(references.length);
    for (const { components } of tracked) {
      expect(new Set(components.map(({ id }) => id)).size).toBe(components.length);
    }
  });
});

describe("Addresses", () => {
  const paths = pathsOf(SEED_CATALOG);

  test("every id can stand in one", () => {
    expect(references.filter((reference) => !/^[a-z\d-]+(\/[a-z\d-]+)?$/.test(reference))).toEqual(
      [],
    );
  });

  test("no page has the one of another page, of a route or an earlier one", () => {
    expect(new Set(paths).size).toBe(paths.length);
    for (const route of ["platforms", "api", "assets"]) expect(paths).not.toContain(`/${route}`);
    expect(paths.filter((path) => path in MOVED)).toEqual([]);
  });
});

describe("Bound components", () => {
  /** The captures that list a page's components with their names. */
  const LISTED = {
    openai: "statuspage/openai-components.json",
    claude: "statuspage/claude-open-incident.json",
    cohere: "statuspage/cohere-components.json",
    perplexity: "statuspage/perplexity-components.json",
    cloudflare: "statuspage/cloudflare-minor-headline.json",
    workos: "statuspage/workos-all-clear.json",
  };
  /** The captures whose text or address names a page's components. */
  const NAMED = {
    "google-cloud": ["google-cloud/products.json", "google-cloud/open-incident.json"],
    spacexsi: ["spacexsi/all-clear.xml", "spacexsi/one-active-incident.xml"],
    deepseek: ["flashduty/deepseek-components.json"],
    meta: ["meta/all-clear.json"],
    azure: ["azure/storage-outage.xml"],
    "aws-us-east-1": ["aws/virginia-outage.xml"],
    "aws-us-east-1-ec2": ["aws/ec2-virginia.xml"],
    "aws-us-west-2": ["aws/oregon-all-clear.xml"],
    "aws-us-west-2-ec2": ["aws/ec2-oregon-resolved.xml"],
    "oracle-cloud": ["oracle/ashburn-disruption.json"],
  };

  test.each(Object.entries(LISTED))("%s lists each one under the same name", (page, path) => {
    const feed = JSON.parse(capture(path)) as { components: { id: string; name: string }[] };
    const listed = new Map(feed.components.map(({ id, name }) => [id, name]));
    for (const { id, name } of boundTo(page)) expect(listed.get(id)).toBe(name);
  });

  test.each(Object.entries(NAMED))("%s has named each one", (page, paths) => {
    const words = paths.map((path) => `${capture(path)} ${sourceOf(path).url}`).join(" ");
    for (const { id } of boundTo(page)) {
      for (const part of id.replace("/everywhere", "").split("/")) {
        expect(words).toMatch(new RegExp(`(?<![\\w-])${part}(?![A-Za-z\\d-])`));
      }
    }
  });

  test("DeepSeek's ids belong to the components that the catalog lists them under", () => {
    const { data } = JSON.parse(capture("flashduty/deepseek-components.json")) as {
      data: { page: { components: { component_id: string; name: string }[] } };
    };
    const names = new Map(data.page.components.map(({ component_id: id, name }) => [id, name]));
    expect(boundTo("deepseek").map(({ id, name }) => [name, names.get(id)])).toEqual([
      ["Chat Service", "对话服务(Chatservice)"],
      ["File Upload Service", "上传文件服务(File Upload Service)"],
      ["Search Service", "搜索服务(Search Service)"],
      ["DeepSeek V4 Pro API Service", "DeepSeek V4 Pro API服务(API Service)"],
      ["DeepSeek V4.1 Flash API Service", "DeepSeek V4.1 Flash API服务(API Service)"],
      ["Search API Service", "搜索API服务(Search API Service)"],
      ["Fetch API Service", "抓取API服务(Fetch API Service)"],
    ]);
  });

  test("SpaceXSI's ids belong to the components and products that the catalog lists them under", () => {
    const feeds = capture("spacexsi/one-active-incident.xml") + capture("spacexsi/all-clear.xml");
    const items = feeds.matchAll(
      /<title>\[(.+?)\] .*<\/title>\s*<link>https:\/\/[^/]+\/([^/]+)\//g,
    );
    const names = new Map([...items].map(([, name = "", id = ""]) => [id, name]));
    for (const { id: product, page, components } of products) {
      for (const { id, name } of page === "spacexsi" ? components : []) {
        const given =
          product === "api" ? [`Grok API: ${name}`] : [`Grok: ${name}`, `Grok (${name})`];
        expect(given).toContain(names.get(id));
      }
    }
  });

  test("OpenAI's components count for the product they belong to", () => {
    const bound = products.filter(({ page }) => page === "openai");
    const names = bound.map(({ id, components }) => [id, components.map(({ name }) => name)]);
    expect(Object.fromEntries(names)).toEqual({
      chatgpt: [
        "Conversations",
        "Login",
        "ChatGPT Work",
        "Codex in ChatGPT Desktop",
        "Compliance API",
        "Search",
        "File uploads",
        "Voice mode",
        "Image Generation",
        "Deep Research",
        "Agent",
        "Space",
        "Sites",
        "Plugins",
      ],
      api: [
        "Responses",
        "Chat Completions",
        "Agents",
        "Decisions",
        "Fine-tuning",
        "Embeddings",
        "Images",
        "Batch",
        "Audio",
        "Moderations",
        "Realtime",
        "Files",
        "Login",
        "Live",
      ],
      dots: ["Dots"],
    });
  });

  test("Cohere's models count for the product in their name", () => {
    for (const { id: product, components } of products.filter(({ page }) => page === "cohere")) {
      const models = components.filter(({ name }) => /-v?\d|-plus|-vision/.test(name));
      expect(models.length).toBeGreaterThan(0);
      for (const { name } of models) expect(name.startsWith(product)).toBe(true);
    }
  });

  test("Azure's regions go by the names its feed uses", () => {
    const names = platforms
      .filter(({ id }) => id === "azure")
      .flatMap(({ parts }) => parts.map(({ name, components }) => [name, components[0]?.id]));
    expect(names).toEqual([
      ["East US 2", "East US 2"],
      ["South Central US", "South Central US"],
      ["West Europe", "West Europe"],
      ["Non-regional services", "Public Non-Regional"],
    ]);
  });

  test("Oracle's ids belong to the region and the service they're bound for", () => {
    const { regionHealthReports: regions } = JSON.parse(
      capture("oracle/ashburn-disruption.json"),
    ) as {
      regionHealthReports: {
        regionId: string;
        regionCanonicalName: string;
        serviceHealthReports: { serviceId: string; serviceName: string }[];
      }[];
    };
    const named = regions.flatMap(({ regionId, regionCanonicalName, serviceHealthReports }) =>
      serviceHealthReports.map(
        ({ serviceId, serviceName }) =>
          [`${regionId}/${serviceId}`, `${regionCanonicalName}: ${serviceName}`] as const,
      ),
    );
    expect(boundTo("oracle-cloud").map(({ id }) => new Map<string, string>(named).get(id))).toEqual(
      ["us-ashburn-1: Oracle Cloud Infrastructure Compute"],
    );
  });

  test("the captures above cover every page with components", () => {
    expect(new Set(boundComponents.map(({ page }) => page))).toEqual(
      new Set([...Object.keys(LISTED), ...Object.keys(NAMED)]),
    );
  });

  test("Google's products go by the names Google gives them, a location aside", () => {
    const titles = new Map(GOOGLE_PRODUCTS.map(({ id, current_title }) => [id, current_title]));
    for (const { id, name } of boundTo("google-cloud")) {
      const [product = "", location] = id.split("/");
      expect(name).toBe(`${titles.get(product) ?? ""}${location ? ` (${location})` : ""}`);
    }
  });

  test("the catalog binds every active Google product with one of the Gemini platform's names in its title, and six others", () => {
    // The names that https://status.cloud.google.com/summary marks as inactive.
    const inactive = /AutoML Text|AutoML Video|Data Labeling|Explainable AI|Vizier/;
    const named = GOOGLE_PRODUCTS.filter(
      ({ current_title: title }) =>
        /Agent Platform|Gemini platform|Vertex AI/.test(title) && !inactive.test(title),
    );
    // The rest of the platform goes by names of its own.
    const others = [
      "Gemini Live Translate",
      "Gemini Transcribe",
      "Provisioned Throughput",
      "Agent Registry",
      "Agent Gateway",
      "Colab Enterprise",
    ];
    const agentPlatform = products.find(({ id }) => id === "agent-platform");
    const bound = agentPlatform?.components.map(({ name }) => name.replace(" (global)", ""));
    expect(new Set(bound)).toEqual(
      new Set([...named.map(({ current_title: title }) => title), ...others]),
    );
  });

  test("on a page with two feeds, the one that lists every component comes first", () => {
    const formats = Object.values(pages).map(({ feeds }) => feeds.map(({ format }) => format));
    expect(formats.filter(({ length }) => length > 1)).toEqual([
      ["statuspage", "incident-io"],
      ["statuspage", "incident-io"],
    ]);
  });
});

test("Cloudflare stands on its network, and no other platform has a main part", () => {
  const mainParts = platforms.flatMap(({ id, main, parts }) =>
    main === undefined ? [] : [[id, parts.find((part) => part.id === main)?.name]],
  );
  expect(mainParts).toEqual([["cloudflare", "Network"]]);
});

describe("What takes each product and part down", () => {
  // How many components each one has, then those that carry the whole and those that share it.
  const CARRIED_BY = {
    "openai/chatgpt": [14, ["Conversations", "Login"], []],
    "openai/api": [14, [], ["Responses", "Chat Completions"]],
    "openai/dots": [1, ["Dots"], []],
    "anthropic/claude-api": [2, ["Claude API (api.anthropic.com)"], []],
    "anthropic/claude-ai": [1, ["claude.ai"], []],
    "anthropic/claude-code": [1, ["Claude Code"], []],
    "google/gemini-api": [0, [], []],
    "google/agent-platform": [29, ["Gemini on Agent Platform (global)"], []],
    "spacexsi/grok": [7, [], ["grok.com", "iOS", "Android"]],
    "spacexsi/api": [5, ["Chat"], ["Chat (Global, api.x.ai)", "Chat (US, us.api.x.ai)"]],
    "deepseek/chat": [3, ["Chat Service"], []],
    "deepseek/api": [4, [], ["DeepSeek V4 Pro API Service", "DeepSeek V4.1 Flash API Service"]],
    "cohere/command": [
      11,
      ["All Endpoints", "All Models", "Infrastructure"],
      [
        "command-a-plus-05-2026",
        "command-a-reasoning-08-2025",
        "command-a-vision-07-2025",
        "command-a-translate-08-2025",
        "command-a-03-2025",
        "command-r-plus-08-2024",
        "command-r-08-2024",
        "command-r7b-12-2024",
      ],
    ],
    "cohere/embed": [9, ["All Endpoints", "All Models", "Infrastructure", "embeddings"], []],
    "cohere/rerank": [8, ["All Endpoints", "All Models", "Infrastructure"], []],
    "perplexity/perplexity": [2, [], ["Website", "App"]],
    "perplexity/agent-api": [1, ["API"], []],
    "meta/model-api": [2, ["Meta Model API"], []],
    "meta/muse": [0, [], []],
    "azure/east-us-2": [1, ["East US 2"], []],
    "azure/south-central-us": [1, ["South Central US"], []],
    "azure/west-europe": [1, ["West Europe"], []],
    "azure/non-regional": [1, ["Public Non-Regional"], []],
    "cloudflare/cdn-cache": [1, ["CDN/Cache"], []],
    "cloudflare/network": [1, ["Network"], []],
    "aws/us-east-1": [
      2,
      ["Multiple services (N. Virginia)", "Amazon Elastic Compute Cloud (N. Virginia)"],
      [],
    ],
    "aws/us-west-2": [
      2,
      ["Multiple services (Oregon)", "Amazon Elastic Compute Cloud (Oregon)"],
      [],
    ],
    "google-cloud/us-central1": [
      2,
      ["Google Compute Engine (us-central1)", "Google Compute Engine (everywhere)"],
      [],
    ],
    "oracle-cloud/us-ashburn-1": [1, ["Oracle Cloud Infrastructure Compute"], []],
    "workos/sso": [1, ["SSO"], []],
    "workos/directory-sync": [1, ["Directory Sync"], []],
  };

  test("each one keeps its components and what they carry", () => {
    const carrying = ({ components }: Tracked, part: "whole" | "share"): string[] =>
      components.filter(({ carries }) => carries === part).map(({ name }) => name);
    const bound = [
      ...providers.flatMap(({ id, products }) => products.map((item) => [id, item] as const)),
      ...platforms.flatMap(({ id, parts }) => parts.map((item) => [id, item] as const)),
    ].map(([owner, item]) => [
      `${owner}/${item.id}`,
      [item.components.length, carrying(item, "whole"), carrying(item, "share")],
    ]);
    expect(Object.fromEntries(bound)).toEqual(CARRIED_BY);
  });
});
