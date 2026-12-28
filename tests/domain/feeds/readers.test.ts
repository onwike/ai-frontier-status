import { describe, expect, test } from "vitest";
import { FEED_READERS, type FeedFormat } from "../../../src/domain/feeds/readers.ts";
import { ShapeError } from "../../../src/domain/shape.ts";
import { capture, DEEPSEEK, deepseekIncidents, edited, googleIncident } from "./captures.ts";

const troubleIn = (states: ReadonlyMap<string, string>): string[] =>
  [...states].filter(([, state]) => state !== "Operational").map(([id]) => id);

describe("Statuspage", () => {
  const read = FEED_READERS.statuspage;
  const CDN = "5wnz34mhfhrk";
  const NETWORK = "4n0gb0kh02gf";

  test("each component has the state its page gives it", () => {
    const { states, unnamed } = read(capture("statuspage/claude-outage.json"));
    expect(Object.fromEntries(states)).toEqual({
      rwppv331jlwc: "Down",
      "0qbwn08sd68x": "Operational",
      k8w3r06qmzrp: "Down",
      yyzkbfz2thpt: "Down",
      bpp5gb3hpjcl: "Down",
      "0scnb50nvy53": "Operational",
    });
    expect(unnamed).toBe("Not listed");
  });

  test("an open critical incident changes nothing while every component works", () => {
    const { states } = read(capture("statuspage/claude-open-incident.json"));
    expect(states.size).toBe(6);
    expect(troubleIn(states)).toEqual([]);
  });

  test("a degraded headline changes no component that works", () => {
    const { states } = read(capture("statuspage/cloudflare-minor-headline.json"));
    expect(states.get(CDN)).toBe("Operational");
    expect(states.get(NETWORK)).toBe("Operational");
  });

  test("a page's summary and its list of components read the same", () => {
    const summary = read(capture("statuspage/openai-summary.json"));
    expect(summary).toEqual(read(capture("statuspage/openai-components.json")));
    expect(summary.states.size).toBe(36);
  });

  test("in a global outage, a component that works still reads as Operational", () => {
    const { states } = read(capture("statuspage/cloudflare-global-outage.json"));
    expect(states.get(NETWORK)).toBe("Down");
    expect(states.get(CDN)).toBe("Operational");
  });

  test.each([
    ["operational", "Operational"],
    ["under_maintenance", "Degraded"],
    ["degraded_performance", "Degraded"],
    ["partial_outage", "Degraded"],
    ["major_outage", "Down"],
    ["full_outage", "Down"],
  ])("%s means %s", (word, state) => {
    const { states } = read(edited("statuspage/claude-outage.json", "major_outage", word));
    expect(states.get("rwppv331jlwc")).toBe(state);
  });
});

describe("incident.io", () => {
  const read = FEED_READERS["incident-io"];

  test("without an incident, every component works", () => {
    const { states, unnamed } = read(capture("incident-io/openai-all-clear.json"));
    expect(states.size).toBe(0);
    expect(unnamed).toBe("Operational");
  });

  test("an open incident counts for the component it names, and for no other", () => {
    const { states, unnamed } = read(capture("incident-io/open-incident.json"));
    expect([...states]).toEqual([["01HEJCK9PNF6J5FMCZE1G5DGQK", "Degraded"]]);
    expect(unnamed).toBe("Operational");
  });

  test("maintenance counts once it's in progress", () => {
    const filedUnder = (kind: string): string =>
      capture("incident-io/open-incident.json").replace(
        new RegExp(`ongoing_incidents|${kind}`, "g"),
        (name) => (name === kind ? "ongoing_incidents" : kind),
      );
    const { states } = read(filedUnder("in_progress_maintenances"));
    expect(troubleIn(states)).toEqual(["01HEJCK9PNF6J5FMCZE1G5DGQK"]);
    expect(read(filedUnder("scheduled_maintenances")).states.size).toBe(0);
  });

  test("an incident and maintenance count side by side", () => {
    const both = edited(
      "incident-io/open-incident.json",
      '"in_progress_maintenances":[]',
      '"in_progress_maintenances":[{"affected_components":[{"id":"a","current_status":"under_maintenance"}]}]',
    );
    expect(troubleIn(read(both).states)).toEqual(["01HEJCK9PNF6J5FMCZE1G5DGQK", "a"]);
  });
});

describe("Flashduty", () => {
  const read = FEED_READERS.flashduty;
  const { chat, search } = DEEPSEEK;
  const affecting = (status: unknown) => ({
    affected_components: [{ component_id: chat, status }],
  });

  test("without an incident, every component that the page lists works", () => {
    const { states, unnamed } = read(capture("flashduty/deepseek-components.json"));
    expect(states.size).toBe(7);
    expect(troubleIn(states)).toEqual([]);
    expect(unnamed).toBe("Not listed");
  });

  test("an open incident counts for the component it names, and for no other", () => {
    const { states } = read(deepseekIncidents({}));
    expect(states.size).toBe(7);
    expect(states.get(chat)).toBe("Degraded");
    expect(troubleIn(states)).toEqual([chat]);
  });

  test("a component that the page drops isn't listed", () => {
    const { states } = read(
      edited(
        "flashduty/deepseek-components.json",
        `"component_id":"${search}"`,
        '"component_id":"new"',
      ),
    );
    expect(states.has(search)).toBe(false);
  });

  test("an incident adds no component that the page doesn't list", () => {
    const { states } = read(
      deepseekIncidents({ affected_components: [{ component_id: "gone", status: "full_outage" }] }),
    );
    expect(states.size).toBe(7);
    expect(states.has("gone")).toBe(false);
  });

  test.each([
    ["operational", "Operational"],
    ["degraded", "Degraded"],
    ["maintenance", "Degraded"],
    ["under_maintenance", "Degraded"],
    ["partial_outage", "Degraded"],
    ["full_outage", "Down"],
  ])("%s means %s", (word, state) => {
    expect(read(deepseekIncidents(affecting(word))).states.get(chat)).toBe(state);
  });

  test.each([
    ["investigating", "Down"],
    ["identified", "Down"],
    ["monitoring", "Down"],
    ["ongoing", "Down"],
    ["in_progress", "Down"],
    ["scheduled", "Operational"],
    ["resolved", "Operational"],
    ["completed", "Operational"],
  ])("a full outage in a change that is %s reads as %s", (status, state) => {
    const body = deepseekIncidents({ ...affecting("full_outage"), status });
    expect(read(body).states.get(chat)).toBe(state);
  });

  test.each([
    ["operational", "degraded", "Degraded"],
    ["degraded", "full_outage", "Down"],
  ])("of two incidents that say %s and %s, the worse one counts", (milder, worse, state) => {
    const incidents = [milder, worse].map(affecting);
    expect(read(deepseekIncidents(...incidents)).states.get(chat)).toBe(state);
    expect(read(deepseekIncidents(...incidents.toReversed())).states.get(chat)).toBe(state);
  });

  test("an incident without components changes none", () => {
    const { states } = read(deepseekIncidents({ affected_components: undefined }));
    expect(states.size).toBe(7);
    expect(troubleIn(states)).toEqual([]);
  });

  test.each([
    ["an unknown phase", { status: "on_fire" }, "active_changes[0].status"],
    ["no phase", { status: undefined }, "active_changes[0].status"],
    ["an unknown state", affecting("on_fire"), "affected_components[0].status"],
    ["no state", affecting(undefined), "affected_components[0].status"],
    ["a component without an id", { affected_components: [{}] }, "[0].component_id"],
    ["no list of components", { affected_components: null }, "affected_components"],
  ])("an incident with %s fails", (_, fields, place) => {
    const body = deepseekIncidents(fields);
    expect(() => read(body)).toThrow(ShapeError);
    expect(() => read(body)).toThrow(place);
  });
});

describe("Instatus", () => {
  const read = FEED_READERS.instatus;
  const GROUP = "ck6p7w2au0d8x0774znmtd8lw";
  const COMPONENT_IN_GROUP = "ckox7wlgs817333wcna6nc7ec6z";

  test("the page lists its groups and the components inside them", () => {
    const { states, unnamed } = read(capture("instatus/all-clear.json"));
    expect(states.size).toBe(18);
    expect(states.get(GROUP)).toBe("Operational");
    expect(states.get(COMPONENT_IN_GROUP)).toBe("Operational");
    expect(unnamed).toBe("Not listed");
  });

  test.each([
    ["OPERATIONAL", "Operational"],
    ["UNDERMAINTENANCE", "Degraded"],
    ["DEGRADEDPERFORMANCE", "Degraded"],
    ["PARTIALOUTAGE", "Degraded"],
    ["MAJOROUTAGE", "Down"],
  ])("%s means %s", (word, state) => {
    const { states } = read(edited("instatus/all-clear.json", "OPERATIONAL", word));
    expect(states.get("cmcl2twh3003tgf1tswf33ych")).toBe(state);
  });

  test("a component counts however deep its group stands", () => {
    const deep = '{"id":"deep","status":"MAJOROUTAGE","children":[]}';
    const nested = edited(
      "instatus/all-clear.json",
      '"children":[]',
      `"children":[{"id":"group","status":"OPERATIONAL","children":[${deep}]}]`,
    );
    expect(read(nested).states.get("deep")).toBe("Down");
  });
});

describe("Google Cloud", () => {
  const read = FEED_READERS["google-cloud"];
  const COMPUTE_ENGINE = "L3ggmi3Jy4xJmgodFA9K";

  test("an open incident counts for each of its products, in the location it names and no other", () => {
    const { states, unnamed } = read(capture("google-cloud/open-incident.json"));
    expect(states.size).toBe(38 * 2);
    expect(states.get(COMPUTE_ENGINE)).toBe("Degraded");
    expect(states.get(`${COMPUTE_ENGINE}/europe-west2`)).toBe("Degraded");
    expect(unnamed).toBe("Operational");
  });

  test.each([
    ["two regions", ["us-east1", "us-west1"], ["us-east1", "us-west1"]],
    ["the global location and a region", ["global", "us-west1"], ["global", "us-west1"]],
    ["a region and the global location", ["us-west1", "global"], ["us-west1", "global"]],
    ["the global location alone", ["global", "everywhere"], ["global"]],
    ["no location", ["global"], []],
  ])("an open incident that names %s counts under %j", (_, counted, named) => {
    const body = googleIncident({ currently_affected_locations: named.map((id) => ({ id })) });
    const ids = [...read(body).states.keys()].filter((id) => id.startsWith(COMPUTE_ENGINE));
    expect(ids).toEqual([COMPUTE_ENGINE, ...counted.map((id) => `${COMPUTE_ENGINE}/${id}`)]);
  });

  test("an open incident that names no product changes none", () => {
    const { states, unnamed } = read(googleIncident({ affected_products: [] }));
    expect(states.size).toBe(0);
    expect(unnamed).toBe("Operational");
  });

  test("an incident is over once it has an end", () => {
    const onlyInEndedIncidents = "3zaaDb7antc73BM1UAVT";
    const body = capture("google-cloud/open-incident.json");
    expect(body).toContain(onlyInEndedIncidents);
    expect(read(body).states.has(onlyInEndedIncidents)).toBe(false);
    expect(read(googleIncident({ end: null })).states.has(COMPUTE_ENGINE)).toBe(true);
  });

  test.each([
    ["AVAILABLE", "Operational"],
    ["SERVICE_INFORMATION", "Degraded"],
    ["SERVICE_DISRUPTION", "Degraded"],
    ["SERVICE_OUTAGE", "Down"],
  ])("%s means %s", (status, state) => {
    const { states } = read(googleIncident({ most_recent_update: { status } }));
    expect(states.get(COMPUTE_ENGINE)).toBe(state);
  });

  test("an open incident with an unknown status fails", () => {
    const body = googleIncident({ most_recent_update: { status: "SERVICE_FIRE" } });
    expect(() => read(body)).toThrow("incidents[0].most_recent_update.status");
  });
});

describe("AWS", () => {
  const read = FEED_READERS.aws;

  test("an event counts for the service and region in its guid", () => {
    const { states, unnamed } = read(capture("aws/virginia-outage.xml"));
    expect([...states]).toEqual([["multipleservices-us-east-1", "Degraded"]]);
    expect(unnamed).toBe("Operational");
  });

  test.each([
    [
      "two-open-events",
      { "multipleservices-me-central-1": "Down", "multipleservices-me-south-1": "Down" },
    ],
    [
      "resolved-beside-open",
      {
        cloudfront: "Operational",
        "multipleservices-eu-central-1": "Operational",
        "multipleservices-me-central-1": "Down",
        "multipleservices-me-south-1": "Down",
      },
    ],
  ])(
    "%s: the newest update of an event decides, wherever it stands in the feed",
    (name, states) => {
      const body = capture(`aws/${name}.xml`);
      const items = body.match(/<item>[\s\S]*?<\/item>/g) ?? [];
      const reversed = `<rss><channel>${items.toReversed().join("")}</channel></rss>`;
      expect(Object.fromEntries(read(body).states)).toEqual(states);
      expect(Object.fromEntries(read(reversed).states)).toEqual(states);
    },
  );

  test("one service in one region has its own events", () => {
    const { states } = read(capture("aws/ec2-virginia.xml"));
    expect([...states]).toEqual([["ec2-us-east-1", "Degraded"]]);
    const { states: resolved } = read(capture("aws/ec2-oregon-resolved.xml"));
    expect([...resolved]).toEqual([["ec2-us-west-2", "Operational"]]);
  });

  test("a title that says [RESOLVED] ends the event, whatever its first words are", () => {
    const body = edited(
      "aws/resolved-beside-open.xml",
      "Service is operating normally: [RESOLVED]",
      "Informational message: [RESOLVED]",
    );
    expect(read(body).states.get("cloudfront")).toBe("Operational");
  });

  test.each([
    ["Service is operating normally", "Operational"],
    ["Informational message", "Degraded"],
    ["Service impact", "Degraded"],
    ["Service degradation", "Degraded"],
    ["Service disruption", "Down"],
  ])("%s means %s", (words, state) => {
    const { states } = read(edited("aws/virginia-outage.xml", "Service degradation", words));
    expect(states.get("multipleservices-us-east-1")).toBe(state);
  });
});

describe("Azure", () => {
  const read = FEED_READERS.azure;

  test("without an event, every service and region works", () => {
    const { states, unnamed } = read(capture("azure/all-clear.xml"));
    expect(states.size).toBe(0);
    expect(unnamed).toBe("Operational");
  });

  test("an event counts for each service and region it names", () => {
    const { states, unnamed } = read(capture("azure/storage-outage.xml"));
    expect(states.size).toBe(51);
    for (const name of ["Storage Accounts", "East US 2", "South Central US", "West Europe"]) {
      expect(states.get(name)).toBe("Degraded");
    }
    expect(unnamed).toBe("Operational");
  });

  test("an event that names neither counts as non-regional", () => {
    const { states, unnamed } = read(capture("azure/dns-outage.xml"));
    expect([...states]).toEqual([["Public Non-Regional", "Degraded"]]);
    expect(unnamed).toBe("Operational");
  });

  test("two events count side by side, in either order", () => {
    const event = "azure/dns-outage.xml";
    const second = "<item><category>Poland Central</category></item>";
    for (const body of [
      edited(event, "<item>", `${second}<item>`),
      edited(event, "</item>", `</item>${second}`),
    ]) {
      const named = [...read(body).states.keys()].sort();
      expect(named).toEqual(["Poland Central", "Public Non-Regional"]);
    }
  });

  test("a name keeps the characters that XML escapes", () => {
    const body = edited("azure/storage-outage.xml", "Key Vault", "Keys &amp; Secrets");
    expect(read(body).states.has("Keys & Secrets")).toBe(true);
  });
});

describe("Oracle", () => {
  const read = FEED_READERS.oracle;
  const COMPUTE = "1562a98f-eb31-47b0-9af9-1e87a6e59a9f";
  const ASHBURN = `df9e6f16-f727-4170-9a11-939503a5f19c/${COMPUTE}`;
  const PHOENIX = `3997e04c-2a33-48ed-833f-674e207b1a15/${COMPUTE}`;

  test("the same service has its own state in each region", () => {
    const { states, unnamed } = read(capture("oracle/ashburn-disruption.json"));
    expect(states.get(ASHBURN)).toBe("Degraded");
    expect(states.get(PHOENIX)).toBe("Operational");
    expect(troubleIn(states)).toHaveLength(20);
    expect(unnamed).toBe("Not listed");
  });

  test.each([
    ["NormalPerformance", "Operational"],
    ["Informational", "Operational"],
    ["ServiceDisruption", "Degraded"],
    ["ServiceDown", "Down"],
  ])("%s means %s", (word, state) => {
    const { states } = read(edited("oracle/ashburn-disruption.json", "NormalPerformance", word));
    expect([...states.values()][0]).toBe(state);
  });
});

describe("Meta", () => {
  const read = FEED_READERS.meta;

  test.each([
    ["operational", "Operational"],
    ["resolved", "Operational"],
    ["degraded", "Degraded"],
    ["outage", "Down"],
  ])("%s means %s", (word, state) => {
    const { states } = read(edited("meta/all-clear.json", "operational", word));
    expect(Object.fromEntries(states)).toEqual({
      service_status: state,
      model_statuses: "Operational",
    });
    const model = `"model_statuses":[{"status":"${word}"}]`;
    const { states: withModel } = read(edited("meta/all-clear.json", '"model_statuses":[]', model));
    expect(withModel.get("model_statuses")).toBe(state);
  });

  test("its models count together, and the worst state among them decides", () => {
    const models =
      '"model_statuses":[{"status":"operational"},{"status":"outage"},{"status":"degraded"}]';
    const { states } = read(edited("meta/all-clear.json", '"model_statuses":[]', models));
    expect(Object.fromEntries(states)).toEqual({
      service_status: "Operational",
      model_statuses: "Down",
    });
  });

  test("an API that isn't alive is down, whatever its status says", () => {
    const { states } = read(edited("meta/all-clear.json", "true", "false"));
    expect(states.get("service_status")).toBe("Down");
  });
});

describe("SpaceXSI", () => {
  const read = FEED_READERS.spacexsi;

  test("only an active incident counts, for the component in its link", () => {
    const { states, unnamed } = read(capture("spacexsi/one-active-incident.xml"));
    expect([...states]).toEqual([["api-global", "Degraded"]]);
    expect(unnamed).toBe("Operational");
  });

  test("an active incident counts as the last item of the feed too", () => {
    const body = capture("spacexsi/one-active-incident.xml");
    const alone = `${body.slice(0, body.indexOf("</item>"))}</item></channel></rss>`;
    expect([...read(alone).states]).toEqual([["api-global", "Degraded"]]);
  });

  test("an outage across products counts for each of them", () => {
    const { states } = read(capture("spacexsi/active-outages.xml"));
    expect(states.size).toBe(8);
    expect(states.get("grok-com")).toBe("Down");
    expect(states.get("api-us-east-1")).toBe("Down");
  });

  test.each([
    ["info", "Degraded"],
    ["disruption", "Degraded"],
    ["outage", "Down"],
  ])("%s means %s", (word, state) => {
    const { states } = read(
      edited("spacexsi/active-outages.xml", "<category>outage", `<category>${word}`),
    );
    expect(states.get("ios-app")).toBe(state);
  });
});

describe("A malformed answer", () => {
  /** For each capture: a passage, what stands in its place, and the place that the error names. */
  const MALFORMED: Readonly<Record<string, readonly [string, string, string][]>> = {
    "statuspage/claude-outage.json": [
      ['"components"', '"parts"', "components"],
      ['"components":[', '"components":[null,', "components[0]"],
      ['"id":"rwppv331jlwc"', '"id":7', "components[0].id"],
      ['"id":"rwppv331jlwc"', '"id":""', "components[0].id"],
      ['"status":"major_outage"', '"state":"major_outage"', "components[0].status"],
      ['"major_outage"', '["major_outage"]', "components[0].status"],
      ['"major_outage"', '"on_fire"', "components[0].status"],
      ['"major_outage"', '"constructor"', "components[0].status"],
    ],
    "incident-io/openai-all-clear.json": [
      ["ongoing_incidents", "incidents", "ongoing_incidents"],
      ['"ongoing_incidents":[]', '"ongoing_incidents":null', "ongoing_incidents"],
      ["in_progress_maintenances", "maintenances", "in_progress_maintenances"],
    ],
    "incident-io/open-incident.json": [
      ["affected_components", "components", "ongoing_incidents[0].affected_components"],
      ['"id":"01HEJCK9PNF6J5FMCZE1G5DGQK",', "", "affected_components[0].id"],
      ["current_status", "status", "affected_components[0].current_status"],
      ['"current_status":"', '"current_status":"very_', "affected_components[0].current_status"],
    ],
    "flashduty/deepseek-components.json": [
      ['"data"', '"result"', "data"],
      ['"page"', '"site"', "data.page"],
      ['"components"', '"parts"', "components"],
      ['"component_id"', '"id"', "components[0].component_id"],
      ['"active_changes"', '"changes"', "active_changes"],
      ['"active_changes":[]', '"active_changes":null', "active_changes"],
      ['"active_changes":[]', '"active_changes":[null]', "active_changes[0]"],
    ],
    "instatus/all-clear.json": [
      ['"children"', '"parts"', "components[0].children"],
      ['"id":"cmcl2twh3003tgf1tswf33ych",', "", "components[0].id"],
      ['"status":"OPERATIONAL"', '"state":"OPERATIONAL"', "components[0].status"],
      ['"OPERATIONAL"', '"FINE"', "components[0].status"],
    ],
    "google-cloud/open-incident.json": [
      ["most_recent_update", "latest", "incidents[0].most_recent_update"],
      ["affected_products", "products", "incidents[0].affected_products"],
      ['"id":"fPovtKbaWN9UTepMm3kJ"', '"key":""', "affected_products[0].id"],
      ['"currently_affected_locations"', '"locations"', "currently_affected_locations"],
      ['"id":"europe-west2"}],"previously', '"key":""}],"previously', "locations[0].id"],
    ],
    "oracle/ashburn-disruption.json": [
      ["regionHealthReports", "regions", "regionHealthReports"],
      ["regionId", "region", "regionHealthReports[0].regionId"],
      ["serviceHealthReports", "reports", "regionHealthReports[0].serviceHealthReports"],
      ['"serviceId"', '"service"', "serviceHealthReports[0].serviceId"],
      ['"serviceStatus"', '"status"', "serviceHealthReports[0].serviceStatus"],
      ["NormalPerformance", "Fine", "serviceHealthReports[0].serviceStatus"],
    ],
    "meta/all-clear.json": [
      ["is_alive", "alive", "is_alive"],
      ["service_status", "status", "service_status"],
      ['"operational"', '"fine"', "service_status"],
      ['true,"service_status":"operational"', 'false,"service_status":"fine"', "service_status"],
      ['"model_statuses":[]', '"model_statuses":[{"id":"a"}]', "model_statuses[0].status"],
      [',"model_statuses":[]', "", "model_statuses"],
      ['"model_statuses":[]', '"model_statuses":null', "model_statuses"],
    ],
    "aws/virginia-outage.xml": [
      ["#multipleservices-us-east-1", "", "item[0].guid"],
      ["_1760946669<", "_1760946669_2<", "item[0].guid"],
      ["_1760946669<", "_<", "item[0].guid"],
      ["Service degradation", "Something new", "item[0].title"],
      ["<title><![CDATA[Service", "<name><![CDATA[Service", "tags of title"],
    ],
    "aws/resolved-beside-open.xml": [
      ["Service is operating normally: [", "Something new: [", "item[0].title"],
    ],
    "azure/storage-outage.xml": [
      ["<category>Web Apps", "<category>Web <b>Apps</b>", "item[0].category"],
    ],
    "spacexsi/active-outages.xml": [
      ["<category>active", "<category>open", "item[0].category[1]"],
      ["<category>active</category>", "", "item[0].category[1]"],
      ["<category>outage", "<category>fire", "item[0].category[0]"],
      ["/ios-app/INCc33a8af", "/INCc33a8af", "item[0].link"],
      ["/ios-app/INCc33a8af", "/ios-app/", "item[0].link"],
      ["/ios-app/INCc33a8af", "/en/ios-app/INCc33a8af", "item[0].link"],
    ],
  };
  const readerOf = (path: string) => FEED_READERS[path.split("/")[0] as FeedFormat];

  test.each(
    Object.entries(MALFORMED).flatMap(([path, edits]) => edits.map((edit) => [path, ...edit])),
  )("%s with %s written as %s fails", (path, passage, replacement, place) => {
    const read = () => readerOf(path)(edited(path, passage, replacement));
    expect(read).toThrow(ShapeError);
    expect(read).toThrow(place);
  });

  test("the error names the place and leaves the value out", () => {
    const body = '{"components":[{"id":"a","status":"on_fire"}]}';
    expect(() => FEED_READERS.statuspage(body)).toThrow(
      new ShapeError("components[0].status holds an unknown word."),
    );
  });

  test.each(Object.entries(FEED_READERS))(
    "%s: a web page, null or an empty answer fails",
    (_, read) => {
      const webPage = "<!doctype html><html><body>All systems operational</body></html>";
      for (const body of [webPage, "null", ""]) expect(() => read(body)).toThrow(ShapeError);
    },
  );

  test.each([
    "aws/two-open-events.xml",
    "azure/storage-outage.xml",
    "statuspage/claude-outage.json",
  ])("%s fails when either half of it is missing", (path) => {
    const body = capture(path);
    const middle = body.length / 2;
    for (const half of [body.slice(0, middle), body.slice(middle)]) {
      expect(() => readerOf(path)(half)).toThrow(ShapeError);
    }
  });

  test("a status page that lists no components fails", () => {
    expect(() => FEED_READERS.statuspage('{"components":[]}')).toThrow(ShapeError);
  });
});
