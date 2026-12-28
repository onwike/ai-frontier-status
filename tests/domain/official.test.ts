import { describe, expect, test } from "vitest";
import type { Catalog } from "../../src/domain/catalog.ts";
import { STALE_AFTER_MINUTES } from "../../src/domain/freshness.ts";
import { officialStates, type Polls } from "../../src/domain/official.ts";
import { SEED_CATALOG } from "../../src/seed-catalog.ts";
import { capture, deepseekIncidents, edited, googleIncident } from "./feeds/captures.ts";
import { FEED, NOW, pollsWith, withComponents } from "./polls.ts";

const OPENAI = "statuspage/openai-components.json";
const CONVERSATIONS = "01JMXBNJXGV1T5GT2M9XA83XNG";
const CHATGPT_LOGIN = "01JMXBNJXG1S2D9V65P1ZZTD94";
const VOICE_MODE = "01JMXBNJXGGT5SR5DB9J7GYY48";
const RESPONSES = "01JP8CD9JR3HR6Y7G4Q75N4DVW";
const CHAT_COMPLETIONS = "01JMXBRMFE6N2NNT7DG6XZQ6PW";
const DEVELOPER_LOGIN = "01JSM5RTJWHRWDTS6Q604VEW3B";
const DOTS = "01M3Q6NERHVE2WPPAQRHBAC6XB";
const SSO = "5ns7gvd8lhw9";
const DIRECTORY_SYNC = "403ts209pj59";
const CDN_CACHE = "5wnz34mhfhrk";
const NETWORK = "4n0gb0kh02gf";

const statesOf = (polls: Polls, catalog: Catalog = SEED_CATALOG, now = NOW) =>
  Object.fromEntries(officialStates(catalog, polls, now));
const quiet = statesOf(pollsWith());

describe("Official state", () => {
  test("on a quiet day, everything a page lists works", () => {
    const { "google/gemini-api": geminiApi, "meta/muse": muse, ...others } = quiet;
    expect(geminiApi).toBe("Unknown");
    expect(muse).toBe("Not listed");
    expect(new Set(Object.values(others))).toEqual(new Set(["Operational"]));
  });

  test("a component that no product is bound to changes nothing, so a page can't add a product", () => {
    const openai = Object.keys(quiet).filter((reference) => reference.startsWith("openai/"));
    expect(openai).toEqual(["openai/chatgpt", "openai/api", "openai/dots"]);
    const added = edited(
      OPENAI,
      '"components":[',
      '"components":[{"id":"new","name":"ChatGPT","status":"full_outage"},',
    );
    expect(statesOf(pollsWith({ [FEED.openai]: added }))).toEqual(quiet);
  });

  test("their ids tell two components with one name apart", () => {
    const login = (id: string) =>
      statesOf(pollsWith({ [FEED.openai]: withComponents(OPENAI, { [id]: "full_outage" }) }));
    expect(login(CHATGPT_LOGIN)).toEqual({ ...quiet, "openai/chatgpt": "Down" });
    expect(login(DEVELOPER_LOGIN)).toEqual({ ...quiet, "openai/api": "Degraded" });
  });

  test("a component that carries the whole product takes it down", () => {
    const infrastructure = { "01HPSPCNBW0R74QDXBWQ10RTC0": "full_outage" };
    const body = withComponents("statuspage/cohere-components.json", infrastructure);
    expect(statesOf(pollsWith({ [FEED.cohere]: body }))).toEqual({
      ...quiet,
      "cohere/command": "Down",
      "cohere/embed": "Down",
      "cohere/rerank": "Down",
    });
  });

  test("components that share a product degrade it one by one, and take it down together", () => {
    const api = (states: Record<string, string>) =>
      statesOf(pollsWith({ [FEED.openai]: withComponents(OPENAI, states) }))["openai/api"];
    expect(api({ [RESPONSES]: "partial_outage" })).toBe("Degraded");
    expect(api({ [RESPONSES]: "full_outage" })).toBe("Degraded");
    expect(api({ [CHAT_COMPLETIONS]: "full_outage" })).toBe("Degraded");
    expect(api({ [RESPONSES]: "full_outage", [CHAT_COMPLETIONS]: "full_outage" })).toBe("Down");
  });

  test("components that share a product take it down together, even beside a working one that carries the whole", () => {
    const command = SEED_CATALOG.providers
      .flatMap(({ products }) => products)
      .find(({ id }) => id === "command");
    const models = command?.components.filter(({ carries }) => carries === "share") ?? [];
    const outage = Object.fromEntries(models.map(({ id }) => [id, "full_outage"]));
    const body = withComponents("statuspage/cohere-components.json", outage);
    expect(statesOf(pollsWith({ [FEED.cohere]: body }))).toEqual({
      ...quiet,
      "cohere/command": "Down",
    });
  });

  test("a component that carries nothing degrades the product at most", () => {
    for (const status of ["degraded_performance", "full_outage"]) {
      const body = withComponents(OPENAI, { [VOICE_MODE]: status });
      const states = statesOf(pollsWith({ [FEED.openai]: body }));
      expect(states).toEqual({ ...quiet, "openai/chatgpt": "Degraded" });
    }
  });

  test("an outage reaches the products whose components are down, and no other", () => {
    const outage = capture("statuspage/claude-outage.json");
    expect(statesOf(pollsWith({ [FEED.claude]: outage }))).toEqual({
      ...quiet,
      "anthropic/claude-api": "Down",
      "anthropic/claude-ai": "Down",
      "anthropic/claude-code": "Down",
    });
  });

  test("Grok is down once its site and both of its apps are", () => {
    const outage = capture("spacexsi/active-outages.xml");
    expect(statesOf(pollsWith({ [FEED.spacexsi]: outage }))["spacexsi/grok"]).toBe("Down");
  });

  test("AWS is degraded while one of its regions is down, and down once both are", () => {
    const virginia = edited("aws/virginia-outage.xml", "Service degradation", "Service disruption");
    expect(statesOf(pollsWith({ [FEED.awsVirginia]: virginia }))).toEqual({
      ...quiet,
      "aws/us-east-1": "Down",
      aws: "Degraded",
    });
    const oregon = virginia.replaceAll("us-east-1", "us-west-2");
    const bothRegions = { [FEED.awsVirginia]: virginia, [FEED.awsOregon]: oregon };
    expect(statesOf(pollsWith(bothRegions)).aws).toBe("Down");
  });

  test.each([
    ["for the whole region", FEED.awsVirginia, "aws/virginia-outage.xml"],
    ["for EC2 there", FEED.awsVirginiaEc2, "aws/ec2-virginia.xml"],
  ])("N. Virginia's own feed %s sets its state and leaves Oregon alone", (_, feed, path) => {
    expect(statesOf(pollsWith({ [feed]: capture(path) }))).toEqual({
      ...quiet,
      "aws/us-east-1": "Degraded",
      aws: "Degraded",
    });
  });

  test("a region is unknown while one of its feeds has no reading", () => {
    const polls = pollsWith();
    polls.delete(FEED.awsOregonEc2);
    expect(statesOf(polls)).toEqual({ ...quiet, "aws/us-west-2": "Unknown", aws: "Unknown" });
  });

  test.each([
    [
      "google-cloud",
      "us-central1",
      FEED.googleCloud,
      googleIncident({
        most_recent_update: { status: "SERVICE_OUTAGE" },
        currently_affected_locations: [{ id: "us-central1" }],
      }),
    ],
    [
      "oracle-cloud",
      "us-ashburn-1",
      FEED.oracle,
      capture("oracle/ashburn-disruption.json").replaceAll("ServiceDisruption", "ServiceDown"),
    ],
  ])(
    "%s is degraded at most while the board tracks one part of it, %s",
    (id, part, feed, outage) => {
      expect(statesOf(pollsWith({ [feed]: outage }))).toEqual({
        ...quiet,
        [`${id}/${part}`]: "Down",
        [id]: "Degraded",
      });
    },
  );

  test("WorkOS is degraded at most while its page lists one part of it", () => {
    const body = withComponents("statuspage/workos-all-clear.json", {
      [SSO]: null,
      [DIRECTORY_SYNC]: "major_outage",
    });
    expect(statesOf(pollsWith({ [FEED.workos]: body }))).toEqual({
      ...quiet,
      "workos/sso": "Not listed",
      "workos/directory-sync": "Down",
      workos: "Degraded",
    });
  });

  test.each([
    ["is down with its network", "operational", "major_outage", "Operational", "Down", "Down"],
    [
      "is degraded without its cache",
      "major_outage",
      "operational",
      "Down",
      "Operational",
      "Degraded",
    ],
    [
      "is down with a network that is its only part left",
      null,
      "major_outage",
      "Not listed",
      "Down",
      "Down",
    ],
    [
      "is degraded without a cache that is its only part left",
      "major_outage",
      null,
      "Down",
      "Not listed",
      "Degraded",
    ],
  ])("Cloudflare %s", (_, cache, network, cacheState, networkState, state) => {
    const body = withComponents("statuspage/cloudflare-minor-headline.json", {
      [CDN_CACHE]: cache,
      [NETWORK]: network,
    });
    expect(statesOf(pollsWith({ [FEED.cloudflare]: body }))).toEqual({
      ...quiet,
      "cloudflare/cdn-cache": cacheState,
      "cloudflare/network": networkState,
      cloudflare: state,
    });
  });

  test("Cloudflare is down in its global outage", () => {
    const outage = capture("statuspage/cloudflare-global-outage.json");
    expect(statesOf(pollsWith({ [FEED.cloudflare]: outage })).cloudflare).toBe("Down");
  });

  test.each([
    ["in its non-regional services", "azure/non-regional-event.xml"],
    ["that names neither a service nor a region", "azure/dns-outage.xml"],
  ])("an Azure event %s leaves its regions alone", (_, path) => {
    expect(statesOf(pollsWith({ [FEED.azure]: capture(path) }))).toEqual({
      ...quiet,
      "azure/non-regional": "Degraded",
      azure: "Degraded",
    });
  });

  test.each([
    ["the global location alone", "Degraded", ["global"]],
    ["the global location and London", "Operational", ["global", "europe-west2"]],
    ["no location", "Operational", []],
  ])("a Google incident that names %s leaves Iowa %s", (_, state, locations) => {
    const incident = googleIncident({
      currently_affected_locations: locations.map((id) => ({ id })),
    });
    const states = statesOf(pollsWith({ [FEED.googleCloud]: incident }));
    expect(states["google-cloud/us-central1"]).toBe(state);
  });

  test.each([
    ["the chat service", "Down", "api-chat"],
    ["one of its two addresses", "Degraded", "api-global"],
  ])("an outage of %s leaves the SpaceXSI API %s", (_, state, component) => {
    const outage = edited(
      "spacexsi/one-active-incident.xml",
      "<category>info</category>\n      <category>active",
      "<category>outage</category>\n      <category>active",
    ).replace("/api-global/ps_665a368941fa8b5a", `/${component}/ps_665a368941fa8b5a`);
    const states = statesOf(pollsWith({ [FEED.spacexsi]: outage }));
    expect(states).toEqual({ ...quiet, "spacexsi/api": state });
  });

  test("trouble with one part shows while another is unknown", () => {
    const polls = pollsWith({ [FEED.awsVirginia]: capture("aws/virginia-outage.xml") });
    polls.delete(FEED.awsOregon);
    expect(statesOf(polls)).toEqual({
      ...quiet,
      "aws/us-east-1": "Degraded",
      "aws/us-west-2": "Unknown",
      aws: "Degraded",
    });
  });

  test("a DeepSeek incident changes the product whose component it names", () => {
    const body = deepseekIncidents({});
    expect(statesOf(pollsWith({ [FEED.deepseek]: body }))).toEqual({
      ...quiet,
      "deepseek/chat": "Degraded",
    });
  });

  test("a DeepSeek incident that names no component changes no state", () => {
    const body = deepseekIncidents({ affected_components: undefined });
    expect(statesOf(pollsWith({ [FEED.deepseek]: body }))).toEqual(quiet);
  });
});

describe("A component that left its page", () => {
  test.each([
    ["its only component", "reads Not listed", [DOTS], { "openai/dots": "Not listed" }],
    ["a component that carries the whole", "keeps its state", [CONVERSATIONS], {}],
    ["both components that carry the whole", "keeps its state", [CONVERSATIONS, CHATGPT_LOGIN], {}],
    ["both components that share it", "keeps its state", [RESPONSES, CHAT_COMPLETIONS], {}],
    ["one of the two components that share it", "keeps its state", [RESPONSES], {}],
    ["a component that carries nothing", "keeps its state", [VOICE_MODE], {}],
  ])("a product that lost %s %s", (_, __, ids, changed) => {
    const body = withComponents(OPENAI, Object.fromEntries(ids.map((id) => [id, null])));
    expect(statesOf(pollsWith({ [FEED.openai]: body }))).toEqual({ ...quiet, ...changed });
  });

  test.each([
    ["Conversations", "full_outage", CONVERSATIONS, "Down"],
    ["Voice mode", "partial_outage", VOICE_MODE, "Degraded"],
  ])(
    "trouble shows even while a component that carries the whole is missing: %s in %s",
    (_, word, id, state) => {
      const body = withComponents(OPENAI, { [CHATGPT_LOGIN]: null, [id]: word });
      expect(statesOf(pollsWith({ [FEED.openai]: body }))["openai/chatgpt"]).toBe(state);
    },
  );

  test("a platform reads Not listed once none of its parts is on the page", () => {
    const body = withComponents("statuspage/workos-all-clear.json", {
      [SSO]: null,
      [DIRECTORY_SYNC]: null,
    });
    expect(statesOf(pollsWith({ [FEED.workos]: body }))).toEqual({
      ...quiet,
      "workos/sso": "Not listed",
      "workos/directory-sync": "Not listed",
      workos: "Not listed",
    });
  });

  test("the share that is left takes the product down alone", () => {
    const body = withComponents(OPENAI, { [RESPONSES]: null, [CHAT_COMPLETIONS]: "full_outage" });
    expect(statesOf(pollsWith({ [FEED.openai]: body }))["openai/api"]).toBe("Down");
  });
});

describe("Freshness", () => {
  const statesAt = (milliseconds: number) =>
    statesOf(pollsWith(), SEED_CATALOG, new Date(NOW.getTime() + milliseconds));
  const limit = STALE_AFTER_MINUTES * 60_000;

  test("a reading counts for 15 minutes, the last moment included", () => {
    expect(STALE_AFTER_MINUTES).toBe(15);
    expect(statesAt(limit)).toEqual(quiet);
  });

  test("an older reading is unknown, and so is one stamped more than 15 minutes ahead", () => {
    for (const states of [statesAt(limit + 1), statesAt(-limit - 1)]) {
      const { "meta/muse": muse, ...others } = states;
      expect(muse).toBe("Not listed");
      expect(new Set(Object.values(others))).toEqual(new Set(["Unknown"]));
    }
  });
});

describe("Fallback feed", () => {
  const incident = (status: string): string =>
    edited(
      "incident-io/openai-all-clear.json",
      '"ongoing_incidents":[]',
      `"ongoing_incidents":[{"affected_components":[{"id":"${CONVERSATIONS}","current_status":"${status}"}]}]`,
    );
  /** The preferred feed says that all is quiet, and that was a moment too long ago. */
  const withStalePreferred = (body: string) => {
    const readAt = new Date(NOW.getTime() - STALE_AFTER_MINUTES * 60_000 - 1);
    const polls = [...pollsWith({ [FEED.openaiFallback]: body })].map(
      ([url, poll]) => [url, url === FEED.openai ? { ...poll, readAt } : poll] as const,
    );
    return statesOf(new Map(polls));
  };

  test("it decides while the preferred feed has no fresh reading", () => {
    expect(withStalePreferred(capture("incident-io/openai-all-clear.json"))).toEqual(quiet);
    expect(withStalePreferred(incident("full_outage"))["openai/chatgpt"]).toBe("Down");
  });

  test("the preferred feed wins where both name a component", () => {
    const states = statesOf(pollsWith({ [FEED.openaiFallback]: incident("full_outage") }));
    expect(states).toEqual(quiet);
  });

  test("it fills in a component that the preferred feed leaves out", () => {
    const states = statesOf(
      pollsWith({
        [FEED.openai]: withComponents(OPENAI, { [CONVERSATIONS]: null }),
        [FEED.openaiFallback]: incident("full_outage"),
      }),
    );
    expect(states["openai/chatgpt"]).toBe("Down");
  });
});

describe("Source evidence", () => {
  test.each(Object.keys(SEED_CATALOG.pages))(
    "without a page that names it, the status page of %s decides nothing",
    (key) => {
      const page = SEED_CATALOG.pages[key];
      if (page === undefined) throw new Error("The page is in the catalog.");
      const catalog = {
        ...SEED_CATALOG,
        pages: { ...SEED_CATALOG.pages, [key]: { ...page, namedBy: null } },
      };
      const states = statesOf(pollsWith(), catalog);
      const rated = [
        ...catalog.providers.map(({ id, products }) => ({ id, items: products })),
        ...catalog.platforms.map(({ id, parts }) => ({ id, items: parts })),
      ].flatMap(({ id, items }) =>
        items.map((item) => ({
          reference: `${id}/${item.id}`,
          readsIt: [item.page, ...item.components.map(({ page }) => page)].includes(key),
        })),
      );
      expect(rated.some(({ readsIt }) => readsIt)).toBe(true);
      for (const { reference, readsIt } of rated) {
        expect(states[reference]).toBe(readsIt ? "Unknown" : quiet[reference]);
      }
    },
  );
});

describe("Resolved incidents", () => {
  test.each([
    [
      "names no component",
      // From the data inside https://web.archive.org/web/20261123231036id_/https://status.auth0.com/
      {
        id: "crdcl48yql3y",
        name: "Elevated Errors on US-1 Public Cloud",
        started_at: "2026-11-19T20:04:00.000Z",
        resolved_at: "2026-11-19T21:18:56.036Z",
        status: "resolved",
        impact: "major",
      },
    ],
    [
      "names a component that a product depends on",
      // Part of an incident in https://status.workos.com/api/v2/incidents.json
      {
        id: "2t6jgp7b90gg",
        status: "resolved",
        impact: "major",
        components: [{ id: SSO, name: "SSO", status: "operational" }],
      },
    ],
  ])("a major one that is over changes no state, when it %s", (_, incident) => {
    const body = edited(
      "statuspage/workos-all-clear.json",
      '"incidents":[]',
      `"incidents":[${JSON.stringify(incident)}]`,
    );
    expect(statesOf(pollsWith({ [FEED.workos]: body }))).toEqual(quiet);
  });
});
