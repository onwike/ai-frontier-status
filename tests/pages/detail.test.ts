import { describe, expect, test } from "vitest";
import type { ReportedState } from "../../src/domain/state.ts";
import type { PageData } from "../../src/pages/data.ts";
import { platformPage, productPage, providerPage, type Detail } from "../../src/pages/detail.ts";
import { componentList, folded } from "../../src/pages/products.ts";
import { at, listing, READER, sample } from "./sample.ts";

const QUIET = sample();
const CASCADE = sample({
  trouble: {
    "cloudflare/network": ["Degraded", at(13, 10)],
    "openai/chatgpt": ["Degraded", at(13, 15)],
  },
});

const found = (page: Detail | null): Detail => {
  if (page === null) throw new Error("There is no such page.");
  return page;
};
const provider = (id: string, data: PageData = QUIET) => found(providerPage(data, READER, id));
const product = (path: string, data: PageData = QUIET) => {
  const [id = "", name = ""] = path.split("/");
  return found(productPage(data, READER, id, name));
};
const platform = (id: string, data: PageData = QUIET) => found(platformPage(data, READER, id));

test("a name that the catalog doesn't hold has no page", () => {
  expect(providerPage(QUIET, READER, "nobody")).toBeNull();
  expect(productPage(QUIET, READER, "openai", "nothing")).toBeNull();
  expect(productPage(QUIET, READER, "nobody", "api")).toBeNull();
  expect(platformPage(QUIET, READER, "openai")).toBeNull();
});

describe("the page of a provider", () => {
  test("starts with what its status page says", () => {
    expect(provider("anthropic")).toMatchObject({
      trail: [{ href: "/providers", name: "Providers" }],
      kind: "Provider",
      polled: { ago: "41 s ago" },
      name: "Anthropic",
      description: "",
      state: "Operational",
      status: "All four components report normal operation.",
      risk: "",
      change: "",
    });
  });

  test("names what is in trouble, what that puts at risk, and since when", () => {
    expect(provider("openai", CASCADE)).toMatchObject({
      state: "Degraded",
      status:
        "Conversations reports degraded performance. 28 of 29 components report normal operation.",
      risk: "API and dots are at risk while Cloudflare and ChatGPT report degraded performance.",
      change: "Changed 1:15 PM today",
    });
    expect(provider("anthropic", CASCADE).risk).toBe(
      "Claude API, claude.ai and Claude Code are at risk while Cloudflare reports degraded performance.",
    );
  });

  test("has the provider's own time of a change, and the incidents keep the poll's", () => {
    const own = { openai: at(13, 13).toISOString(), "openai/chatgpt": at(13, 14).toISOString() };
    const page = provider("openai", { ...CASCADE, changed: own });
    expect(page.change).toBe("Changed 1:13 PM today");
    expect(page.incidents).toEqual(provider("openai", CASCADE).incidents);
    expect(product("openai/chatgpt", { ...CASCADE, changed: own }).change).toBe(
      "Changed 1:14 PM today",
    );
  });

  test("gives a platform its own state, not the one of a part", () => {
    const data = sample({
      trouble: {
        "aws/us-east-1": ["Down", at(13)],
        "workos/directory-sync": ["Down", at(13)],
      },
    });
    expect(provider("anthropic", data).risk).toBe(
      "Claude API, claude.ai and Claude Code are at risk while AWS and WorkOS report degraded performance.",
    );
    expect(product("openai/chatgpt", data)).toMatchObject({
      risk: "ChatGPT is at risk while AWS and WorkOS report degraded performance.",
    });
    const regions = sample({
      trouble: { "aws/us-east-1": ["Degraded", at(13)], "aws/us-west-2": ["Degraded", at(13)] },
    });
    expect(provider("perplexity", regions).risk).toBe(
      "Perplexity and Agent API are at risk while AWS reports degraded performance.",
    );
    const [chat] = provider("openai", data).products;
    const states = new Map(chat?.dependsOn.map(({ name, state }) => [name, state]));
    expect([states.get("AWS"), states.get("WorkOS")]).toEqual(["Degraded", "Degraded"]);
  });

  test("names three components in trouble, counts more of them, and names both where it has two", () => {
    const statusWith = (count: number) => {
      const readings = Object.entries(QUIET.readings).map(([url, { states, ...reading }]) => {
        const first = states.map(
          ([id], index) =>
            [id, index < count ? "Degraded" : "Operational"] as [string, ReportedState],
        );
        return [url, { ...reading, states: first }] as const;
      });
      return provider("openai", { ...QUIET, readings: Object.fromEntries(readings) }).status;
    };
    expect(statusWith(3)).toBe(
      "Conversations, Login and ChatGPT Work report degraded performance. 26 of 29 components report normal operation.",
    );
    expect(statusWith(14)).toBe(
      "14 of 29 components report degraded performance. 15 of 29 components report normal operation.",
    );
    expect(provider("meta").status).toBe("Meta Model API and Models report normal operation.");
  });

  test("gives the age of a stale reading once", () => {
    const { state, status, change } = provider(
      "deepseek",
      sample({ silent: { deepseek: at(13, 9) } }),
    );
    expect([state, status, change]).toEqual([
      "Unknown",
      "The latest reading is 23 minutes old.",
      "",
    ]);
    const hours = sample({ silent: { deepseek: at(10) } });
    expect(provider("deepseek", hours).status).toBe("The latest reading is 212 minutes old.");
  });

  test("leaves the components that the status page doesn't list out of its status", () => {
    const data = listing("claude", "k8w3r06qmzrp");
    expect(provider("anthropic", data)).toMatchObject({
      state: "Operational",
      status: "Claude API (api.anthropic.com) reports normal operation.",
    });
    const { state, status, change, index } = provider("anthropic", listing("claude"));
    expect([state, status, change]).toEqual(["Not listed", "Not listed", ""]);
    expect(index.entries[1]).toMatchObject({ name: "Anthropic", state: "Not listed" });
  });

  test("says the same as its only product when no feed speaks for it", () => {
    const { catalog } = QUIET;
    const providers = catalog.providers.map((one) => ({
      ...one,
      products: one.products.filter(({ id }) => id !== "agent-platform"),
    }));
    const data = { ...QUIET, catalog: { ...catalog, providers } };
    for (const page of [provider("google", data), product("google/gemini-api", data)]) {
      expect([page.state, page.status]).toEqual(["Unknown", "Unknown"]);
    }
  });

  test("lists each product with its components, its dependencies and its probe", () => {
    const [chat, api, dots] = provider("openai", CASCADE).products;
    expect(chat).toMatchObject({
      name: "ChatGPT",
      description:
        "People ask questions and create documents from their own files, on a computer or a phone.",
      href: "/openai/chatgpt",
      state: "Degraded",
      atRisk: false,
      probe: "Probe: reachable, 300 ms nominal",
    });
    expect(chat?.components.shown[0]).toEqual({ name: "Conversations", state: "Degraded" });
    expect(api).toMatchObject({ state: "Operational", atRisk: true });
    expect(dots?.dependsOn).toEqual([
      { name: "ChatGPT", state: "Degraded", href: "/openai/chatgpt" },
    ]);
  });

  test("shows the probe of the product that stands for it", () => {
    expect(provider("openai").probe).toMatchObject({
      heading: "Probe, every 5 minutes",
      product: { name: "API", href: "/openai/api" },
      result: "Reachability",
    });
  });

  test("shows limited public access beside the official status", () => {
    const { probe, products } = provider("meta");
    const restricted = { heading: "Probe", result: "Restricted", figures: [], chart: null };
    const own = { name: "Meta Model API", href: "/meta/model-api" };
    expect(probe).toEqual({ ...restricted, product: own });
    expect(products.map((product) => product.probe)).toEqual([
      "Probe: restricted",
      "Probe: restricted",
    ]);
    expect(product("meta/muse").probe).toEqual({ ...restricted, product: null });
  });

  test("shows how it answered the real requests of the last 24 hours, if there were any", () => {
    const record = { at: at(13, 9).toISOString(), ms: 812, asked: 24, answered: 23 };
    const last = { ...record, at: at(-1, 9).toISOString(), ms: null };
    const data = sample({ more: { requests: { openai: record, meta: last } } });
    const answered = { value: "95.83%", name: "Real requests answered over 24 hours" };
    expect(provider("openai", data).requests).toEqual([
      { value: "812 ms", name: "Last result, 1:09 PM" },
      answered,
    ]);
    expect(provider("meta", data).requests).toEqual([
      { value: "No answer", name: "Last result, Dec 16, 11:09 PM" },
      answered,
    ]);
    const old = { ...record, at: at(-11, 31).toISOString() };
    for (const page of [
      provider("cohere", data),
      provider("openai"),
      provider("openai", sample({ more: { requests: { openai: old } } })),
      product("openai/api", data),
    ])
      expect(page.requests).toEqual([]);
  });

  test("lists the platforms it runs on, each with the parts that the board reads", () => {
    const { dependencies } = provider("openai", CASCADE);
    expect(dependencies).toMatchObject({
      kind: "Platforms",
      text: "Runs on Azure, AWS, Google Cloud, Oracle Cloud and Cloudflare and uses WorkOS for directory sync.",
      from: { code: "OA", platform: false },
    });
    expect(dependencies?.entries).toContainEqual({
      code: "AW",
      name: "AWS",
      href: "/platforms/aws",
      state: "Operational",
      note: "US East (N. Virginia) and US West (Oregon)",
      atRisk: false,
      troubled: false,
    });
    expect(dependencies?.entries).toContainEqual(
      expect.objectContaining({ name: "Cloudflare", state: "Degraded", troubled: true }),
    );
    expect(dependencies?.entries.at(-1)).toMatchObject({ name: "WorkOS", note: "Directory Sync" });
    expect(provider("deepseek").dependencies).toMatchObject({
      text: "The hosted API and chat app run on in-house infrastructure.",
      entries: [],
    });
    expect(provider("meta").dependencies).toBeNull();
  });

  test("shows the state of the part that a row names", () => {
    const rowOf = (page: Detail) => page.dependencies?.entries.at(-1);
    const signOn = sample({ trouble: { "workos/sso": ["Down", at(13)] } });
    const row = { name: "WorkOS", note: "Directory Sync" };
    expect(rowOf(provider("openai", signOn))).toMatchObject({ ...row, state: "Operational" });
    expect(rowOf(product("openai/chatgpt", signOn))).toMatchObject({
      ...row,
      state: "Operational",
    });
    expect(rowOf(provider("anthropic", signOn))).toMatchObject({
      note: "Single sign-on and Directory Sync",
      state: "Degraded",
    });
    const directory = sample({ trouble: { "workos/directory-sync": ["Down", at(13)] } });
    expect(rowOf(provider("openai", directory))).toMatchObject({ ...row, state: "Down" });
  });

  test("marks its own place among the providers", () => {
    const { entries } = provider("openai").index;
    expect(entries).toHaveLength(8);
    expect(entries.filter(({ current }) => current !== null)).toEqual([
      { href: "/openai", code: "OA", name: "OpenAI", state: "Operational", current: "page" },
    ]);
  });
});

describe("the page of a product", () => {
  test("covers that product alone, below its provider", () => {
    const page = product("openai/api", CASCADE);
    expect(page).toMatchObject({
      trail: [
        { href: "/providers", name: "Providers" },
        { href: "/openai", name: "OpenAI" },
      ],
      kind: "Developer platform",
      name: "API",
      description:
        "Developers call models from their own software to generate text, images, audio and video or to run agents.",
      status: "All 14 components report normal operation.",
      risk: "API is at risk while Cloudflare reports degraded performance.",
      products: [],
      probe: { product: null, result: "Reachability" },
      dependencies: { text: "Runs on Azure, AWS, Google Cloud, Oracle Cloud and Cloudflare." },
    });
    expect(page.index.entries.find(({ current }) => current === "true")?.name).toBe("OpenAI");
  });

  test("has no description while the catalog has none", () => {
    const { catalog } = QUIET;
    const [openai] = catalog.providers;
    const [chatgpt] = openai?.products ?? [];
    if (!openai || !chatgpt) throw new Error("ChatGPT is missing.");
    const { id, name, kind, page, components, dependsOn } = chatgpt;
    const bare = { ...openai, products: [{ id, name, kind, page, components, dependsOn }] };
    const data = { ...QUIET, catalog: { ...catalog, providers: [bare] } };
    expect(product("openai/chatgpt", data)).toMatchObject({ description: "" });
    expect(provider("openai", data).products).toMatchObject([{ description: "" }]);
  });

  test("an outage of ChatGPT puts dots at risk and leaves the API as it is", () => {
    const data = sample({ trouble: { "openai/chatgpt": ["Down", at(13)] } });
    expect(product("openai/dots", data)).toMatchObject({
      state: "Operational",
      risk: "dots is at risk while ChatGPT reports an outage.",
      dependencies: { text: "Depends on ChatGPT.", entries: [{ code: "OA", name: "ChatGPT" }] },
    });
    expect(product("openai/api", data)).toMatchObject({ state: "Operational", risk: "" });
  });

  test("says Unknown when no feed speaks for it", () => {
    expect(product("google/gemini-api")).toMatchObject({ state: "Unknown", status: "Unknown" });
  });

  test("says when the status page doesn't list it", () => {
    expect(product("meta/muse")).toMatchObject({
      state: "Not listed",
      status: "Not listed",
      month: { availability: "No data", text: "No data" },
      dependencies: {
        text: "Depends on WhatsApp.",
        entries: [{ code: "WH", href: null, state: "Unknown" }],
      },
    });
  });
});

describe("the page of a platform", () => {
  test("lists its parts and the providers that depend on it", () => {
    const page = platform("cloudflare", CASCADE);
    expect(page).toMatchObject({
      trail: [{ href: "/", name: "Live board" }],
      kind: "Platform",
      state: "Degraded",
      status:
        "Network reports degraded performance. One of two components reports normal operation.",
      change: "Changed 1:10 PM today",
      index: { name: "Platforms" },
      probe: null,
      dependencies: {
        kind: "Providers",
        text: "OpenAI, Anthropic, SpaceXSI and Perplexity run on it.",
        from: { code: "CF", platform: true },
      },
    });
    expect(page.components.shown.map(({ name }) => name)).toEqual(["Network", "CDN/Cache"]);
    expect(page.dependencies?.entries.slice(0, 2)).toEqual([
      {
        code: "OA",
        name: "OpenAI",
        href: "/openai",
        state: "Degraded",
        note: "ChatGPT and API",
        atRisk: false,
        troubled: true,
      },
      {
        code: "AN",
        name: "Anthropic",
        href: "/anthropic",
        state: "Operational",
        note: "Claude API, claude.ai and Claude Code",
        atRisk: true,
        troubled: false,
      },
    ]);
  });

  test("its trouble reaches a provider that uses the part where it is, and no other", () => {
    const openaiWith = (part: string) => {
      const [since, later] = [at(13, 10), at(13, 15)];
      const trouble = {
        [part]: ["Degraded", since],
        "openai/chatgpt": ["Degraded", later],
      } as const;
      return platform("workos", sample({ trouble })).dependencies?.entries[0];
    };
    const openai = { name: "OpenAI", state: "Degraded" };
    expect(openaiWith("workos/directory-sync")).toMatchObject({ ...openai, troubled: true });
    expect(openaiWith("workos/sso")).toMatchObject({ ...openai, troubled: false });
  });

  test("shows a part that its status page doesn't list as such", () => {
    const page = platform("cloudflare", listing("cloudflare", "4n0gb0kh02gf"));
    expect(page).toMatchObject({
      state: "Operational",
      status: "Network reports normal operation.",
    });
    expect(page.components.shown).toContainEqual({ name: "CDN/Cache", state: "Not listed" });
    const bare = platform("workos", listing("workos"));
    expect(bare).toMatchObject({ state: "Not listed", status: "Not listed", change: "" });
    expect(bare.index.entries.at(-1)).toMatchObject({ name: "WorkOS", state: "Not listed" });
  });

  test("gives the age of one region's reading, or of the newest one when every region is Unknown", () => {
    const silent = { "aws-us-east-1": at(12, 30), "aws-us-east-1-ec2": at(12, 30) };
    expect(platform("aws", sample({ silent }))).toMatchObject({
      state: "Unknown",
      status:
        "US East (N. Virginia)’s latest reading is 62 minutes old. One of two components reports normal operation.",
    });
    const every = sample({ silent: { ...silent, "aws-us-west-2": at(13) } });
    expect(platform("aws", every).status).toBe("The latest reading is 32 minutes old.");
  });

  test("says what it's used for when nobody runs on it", () => {
    expect(platform("workos")).toMatchObject({
      status: "Single sign-on and Directory Sync report normal operation.",
      dependencies: {
        text: "OpenAI uses it for directory sync. Anthropic uses it for single sign-on.",
      },
    });
  });
});

describe("the incidents", () => {
  const incident = (reference: string, from: Date, to: Date) => ({
    reference,
    openedAt: from.toISOString(),
    closedAt: to.toISOString(),
    worst: "Degraded" as const,
  });
  const listed = ({ month, incidents }: Detail) => [
    month.text,
    incidents.shown.map(({ who }) => who),
  ];

  test("of a provider name its products", () => {
    const { shown } = provider("openai", CASCADE).incidents;
    expect(shown).toMatchObject([{ who: "ChatGPT", when: "Dec 17, 1:15 PM" }]);
  });

  test("count in the line as often as they stand in the list", () => {
    const apart = [
      incident("openai/chatgpt", at(10, 30), at(12)),
      incident("openai", at(10), at(12)),
      incident("openai/api", at(10), at(11)),
      incident("cohere/embed", at(-24), at(-23)),
    ];
    const data = sample({ more: { incidents: apart } });
    expect(listed(provider("openai", data))).toEqual(["Incidents on Dec 17.", ["ChatGPT", "API"]]);
    expect(listed(product("openai/api", data))).toEqual(["Incident on Dec 17.", [""]]);
    const together = ["aws/us-east-1", "aws/us-west-2", "aws"].map((reference) =>
      incident(reference, at(10), at(11)),
    );
    expect(listed(platform("aws", sample({ more: { incidents: together } })))).toEqual([
      "Incident on Dec 17.",
      ["US East (N. Virginia) and US West (Oregon)"],
    ]);
  });
});

test("a long list folds, and everything in trouble stays in view", () => {
  expect(folded([1, 2, 3], 2)).toEqual({ shown: [1, 2, 3], rest: [] });
  expect(folded([1, 2, 3, 4], 2)).toEqual({ shown: [1, 2], rest: [3, 4] });
  const components = Array.from({ length: 12 }, (_, index) => ({
    name: String(index),
    state: index > 4 ? ("Degraded" as const) : ("Operational" as const),
  }));
  components.push({ name: "last", state: "Down" as never });
  const { shown, rest } = componentList(components);
  expect(shown.map(({ name }) => name)).toEqual(["last", "5", "6", "7", "8", "9", "10", "11"]);
  expect(rest).toHaveLength(5);
});
