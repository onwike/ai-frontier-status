import { describe, expect, test } from "vitest";
import { HISTORY_READERS, type Notice } from "../../../src/domain/feeds/notices.ts";
import { ShapeError } from "../../../src/domain/shape.ts";
import { capture, edited, googleIncident } from "./captures.ts";

const called = (notices: readonly Notice[], title: string): Notice => {
  const [notice, ...others] = notices.filter((one) => one.title === title);
  if (notice === undefined || others.length > 0) throw new Error(`One notice should be ${title}.`);
  return notice;
};

describe("Statuspage's history", () => {
  const read = HISTORY_READERS.statuspage;
  const COHERE = "statuspage/cohere-incidents.json";
  const incident = (changes: object): string => {
    const [first] = (JSON.parse(capture(COHERE)) as { incidents: object[] }).incidents;
    return JSON.stringify({ incidents: [{ ...first, ...changes }] });
  };
  const update = (status: string, display_at: string | null, body: string | null = status) => ({
    status,
    display_at,
    created_at: "2026-09-02T00:00:00Z",
    body,
  });

  test("gives each incident its title, its times and its updates from the first on", () => {
    expect(called(read(capture(COHERE)), "Dashboard Login Service Disruption")).toMatchObject({
      startedAt: "2026-07-23T22:56:25.000Z",
      endedAt: "2026-07-23T23:46:56.000Z",
      components: [],
      steps: [
        { at: "2026-07-23T22:56:25.000Z" },
        { at: "2026-07-23T23:27:24.000Z" },
        { at: "2026-07-23T23:36:27.000Z" },
        {
          at: "2026-07-23T23:46:56.000Z",
          text: "The issue affecting Dashboard login has been resolved. All Cohere services are operating normally. Thank you for your patience while we worked through this.",
        },
      ],
    });
  });

  test("ends with the last update when a page resolves an incident twice", () => {
    const { endedAt, steps } = called(
      read(capture(COHERE)),
      "Documentation Content Loading Issues",
    );
    expect([endedAt, steps.length]).toEqual(["2026-08-05T20:35:00.000Z", 3]);
  });

  test("leaves out an incident without an impact", () => {
    const [none] = read(incident({ impact: "none" }));
    expect(none).toBeUndefined();
    expect(read(capture(COHERE))).toHaveLength(23);
  });

  test("names the components of an incident that is still open", () => {
    expect(read(capture("statuspage/claude-outage.json"))).toEqual([
      {
        id: "q2kg8n613kr3",
        title: "Elevated errors across all models",
        startedAt: "2026-07-29T19:49:45.537Z",
        endedAt: null,
        components: ["rwppv331jlwc", "k8w3r06qmzrp", "yyzkbfz2thpt", "bpp5gb3hpjcl"],
        steps: [
          { at: "2026-07-29T19:49:45.537Z", text: "We are currently investigating this issue." },
        ],
      },
    ]);
  });

  test("leaves out a look back that follows later", () => {
    const updates = [
      update("postmortem", "2026-09-05T10:00:00Z"),
      update("resolved", "2026-09-01T12:00:00Z"),
      update("investigating", "2026-09-01T11:00:00-01:00"),
    ];
    const [notice] = read(incident({ status: "postmortem", incident_updates: updates }));
    expect(notice).toMatchObject({
      startedAt: "2026-09-01T12:00:00.000Z",
      endedAt: "2026-09-01T12:00:00.000Z",
    });
    expect(notice?.steps.map(({ text }) => text)).toEqual(["resolved", "investigating"]);
  });

  test("is open again once a page takes an incident up after resolving it", () => {
    const updates = [
      update("resolved", "2026-09-01T12:00:00Z"),
      update("investigating", "2026-09-01T13:00:00Z"),
    ];
    const [notice] = read(incident({ status: "investigating", incident_updates: updates }));
    expect(notice?.endedAt).toBeNull();
  });

  test("takes the time an update was written when the page gives no other, and drops an empty one", () => {
    const updates = [update("resolved", null, null), update("investigating", null, " ")];
    expect(read(incident({ incident_updates: updates }))).toMatchObject([
      { startedAt: "2026-09-02T00:00:00.000Z", steps: [] },
    ]);
    expect(read(incident({ incident_updates: [] }))).toEqual([]);
  });

  test.each([
    ["{}", "incidents isn't a list."],
    [incident({ name: null }), "incidents[0].name isn't text."],
    [
      incident({ incident_updates: [update("resolved", "soon")] }),
      "incidents[0].incident_updates[0].display_at isn't a time.",
    ],
  ])("says what is wrong with an unknown shape", (body, message) => {
    expect(() => read(body)).toThrow(new ShapeError(message));
  });
});

describe("Google Cloud's history", () => {
  const read = HISTORY_READERS["google-cloud"];

  test("keeps an open incident with its products and their places", () => {
    const [open] = read(capture("google-cloud/open-incident.json"));
    expect(open).toMatchObject({
      title: "Multiple services are experiencing issues in the europe-west2 region.",
      startedAt: "2026-10-20T06:08:00.000Z",
      endedAt: null,
    });
    expect(open?.components.slice(0, 2)).toEqual([
      "fPovtKbaWN9UTepMm3kJ",
      "fPovtKbaWN9UTepMm3kJ/europe-west2",
    ]);
    expect(open?.steps[0]?.text).toMatch(/^Multiple services are .* region\. We are .* …$/);
  });

  test("keeps the places that an incident had when it's over", () => {
    const [over] = read(
      googleIncident({
        end: "2026-10-20T12:08:00+00:00",
        affected_products: [{ title: "Gemini", id: "gemini" }],
        currently_affected_locations: [],
        previously_affected_locations: [{ title: "Iowa", id: "us-central1" }],
      }),
    );
    expect(over).toMatchObject({
      endedAt: "2026-10-20T12:08:00.000Z",
      components: ["gemini", "gemini/us-central1"],
    });
  });
});

describe("SpaceXSI's history", () => {
  const read = HISTORY_READERS.spacexsi;

  test("joins the items of an incident, which stand for one component each", () => {
    const notice = called(
      read(capture("spacexsi/all-clear.xml")),
      "Issues with images and files in Grok and Imagine",
    );
    expect(notice).toMatchObject({
      startedAt: "2026-12-25T23:24:04.000Z",
      endedAt: "2026-12-26T01:57:41.000Z",
      components: ["android-app", "grok-com", "imagine", "ios-app"],
    });
    expect(notice.steps.map(({ text }) => text)).toEqual([
      "We are currently investigating an issue causing image and file uploads, downloads, and generated media to fail in Grok chat and Imagine.",
      "A fix is out and we're monitoring recovery.",
      "This incident has been resolved.",
    ]);
  });

  test("stays open until it's over for each of its components", () => {
    const body = edited(
      "spacexsi/all-clear.xml",
      "<category>resolved</category>",
      "<category>active</category>",
    );
    const { endedAt, components } = called(
      read(body),
      "Issues with images and files in Grok and Imagine",
    );
    expect([endedAt, components.length]).toEqual([null, 4]);
  });

  test("reads an open incident, and the layout that the feed had before", () => {
    const open = (path: string) => read(capture(path)).filter(({ endedAt }) => endedAt === null);
    expect(open("spacexsi/one-active-incident.xml")).toMatchObject([
      { title: "API Document Search Outage", components: ["api-global"] },
    ]);
    const [first, ...others] = open("spacexsi/active-outages.xml");
    expect(first?.steps).toEqual([
      {
        at: "2026-09-03T13:30:00.000Z",
        text: "Grok is experiencing issues. We are working on restoring service as quickly as possible.",
      },
    ]);
    expect(others).toHaveLength(7);
  });

  test("shows a quotation mark as one", () => {
    const body = edited(
      "spacexsi/one-active-incident.xml",
      "API document search (/v1/documents/search) is currently down",
      "The error &quot;429&quot; comes back",
    );
    const [open] = read(body).filter(({ endedAt }) => endedAt === null);
    expect(open?.steps[0]?.text).toMatch(/^The error "429" comes back/);
  });

  test("says so when an item holds no update", () => {
    const body = edited("spacexsi/one-active-incident.xml", "<h3>Investigating</h3>", "");
    expect(() => read(body)).toThrow(new ShapeError("item[0].description holds no update."));
  });
});
