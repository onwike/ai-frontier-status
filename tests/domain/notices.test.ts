import { describe, expect, test } from "vitest";
import { HISTORY_READERS } from "../../src/domain/feeds/notices.ts";
import {
  componentsBehind,
  isConfirmed,
  noticesOn,
  ownChange,
  type PageNotice,
} from "../../src/domain/notices.ts";
import { SEED_CATALOG } from "../../src/seed-catalog.ts";
import { capture } from "./feeds/captures.ts";

const at = (time: string) => `2026-12-17T${time}:00.000Z`;
const notice = (
  title: string,
  startedAt: string,
  endedAt: string | null,
  components: string[] = [],
  page = "acme",
): PageNotice => ({
  id: title,
  title,
  startedAt: at(startedAt),
  endedAt: endedAt === null ? null : at(endedAt),
  components,
  steps: [],
  page,
});
const COMPONENTS = [
  { page: "acme", id: "chat" },
  { page: "acme", id: "login" },
];
const told = (openedAt: string, closedAt: string | null, notices: PageNotice[]) => {
  const span = { openedAt: at(openedAt), closedAt: closedAt === null ? null : at(closedAt) };
  const found = noticesOn(span, COMPONENTS, notices);
  return found && [found.title, ...found.notices.map(({ title }) => title)];
};

describe("An incident on the board", () => {
  test("is told by the notice that was open while it lasted", () => {
    const notices = [
      notice("before", "08:00", "09:59"),
      notice("during", "09:58", "10:40"),
      notice("after", "11:01", null),
    ];
    expect(told("10:00", "11:00", notices)).toEqual(["during", "during"]);
    expect(told("10:41", "11:00", notices)).toBeNull();
    expect(told("11:05", null, notices)).toEqual(["after", "after"]);
  });

  test("takes the notice that began nearest to its opening, before it or after it", () => {
    const long = notice("long", "03:00", null);
    expect(told("10:00", null, [long, notice("late", "10:12", null)])).toEqual(["late", "late"]);
    expect(told("10:00", null, [notice("early", "09:57", null), long])).toEqual(["early", "early"]);
  });

  test("keeps every notice that names one of its components, in the order of their start", () => {
    const notices = [
      notice("third", "12:00", "13:00", ["search", "login"]),
      notice("other product", "10:01", "10:30", ["search"]),
      notice("second", "10:01", "11:00", ["chat"]),
      notice("first", "07:00", "10:20", ["chat"]),
      notice("not said", "10:30", "10:40"),
    ];
    expect(told("10:00", "12:30", notices)).toEqual(["second", "first", "second", "third"]);
  });

  test("has a notice without a component only when both began or ended within an hour", () => {
    const gives = (startedAt: string, endedAt: string | null, closedAt: string | null) =>
      told("10:00", closedAt, [notice("billing", startedAt, endedAt)]) !== null;
    expect([gives("09:00", null, null), gives("08:59", null, null)]).toEqual([true, false]);
    expect([gives("11:00", null, null), gives("11:01", null, null)]).toEqual([true, false]);
    expect([gives("03:00", "13:00", "14:00"), gives("03:00", "12:59", "14:00")]).toEqual([
      true,
      false,
    ]);
    expect(gives("03:00", "13:00", null)).toBe(false);
    expect(told("10:00", null, [notice("chat", "03:00", null, ["chat"])])).toEqual([
      "chat",
      "chat",
    ]);
  });

  test("is told by its own status page alone", () => {
    const other = notice("elsewhere", "10:00", null, [], "other");
    expect(told("10:00", null, [other])).toBeNull();
    const same = notice("elsewhere", "10:00", null, ["chat"], "other");
    expect(told("10:00", null, [same])).toBeNull();
  });
});

describe("The components behind a reference", () => {
  const components = componentsBehind(SEED_CATALOG);

  test("are its own on its status page", () => {
    expect(components.get("cloudflare/network")).toEqual([
      { page: "cloudflare", id: "4n0gb0kh02gf" },
    ]);
    expect(components.get("meta/muse")).toEqual([]);
  });

  test("are those of all its items for a provider or a platform", () => {
    for (const [owner, items] of [
      ...SEED_CATALOG.providers.map(({ id, products }) => [id, products] as const),
      ...SEED_CATALOG.platforms.map(({ id, parts }) => [id, parts] as const),
    ]) {
      expect(components.get(owner)).toEqual(
        items.flatMap(({ id }) => components.get(`${owner}/${id}`) ?? []),
      );
    }
  });

  test("name the page of a component that is read from another feed", () => {
    const pages = new Set((components.get("aws/us-east-1") ?? []).map(({ page }) => page));
    expect([...pages]).toEqual(["aws-us-east-1", "aws-us-east-1-ec2"]);
  });
});

describe("The time that notices give for a change", () => {
  /** The poll of 10:05 noticed the change, and the last reading before it is from 10:00. */
  const timeOf = (change: "begin" | "end", notices: PageNotice[], lastRead: string | null) => {
    const [openedAt, closedAt] =
      change === "begin" ? [at("10:05"), null] : [at("08:00"), at("10:05")];
    return ownChange({ openedAt, closedAt }, notices, lastRead);
  };

  test.each<[string, "begin" | "end", PageNotice[], string | null]>([
    ["began between the two", "begin", [notice("a", "10:03", null)], "10:03"],
    ["began with the poll", "begin", [notice("a", "10:05", null)], "10:05"],
    ["began with the reading", "begin", [notice("a", "10:00", null)], null],
    ["began before the reading", "begin", [notice("a", "09:58", null)], null],
    ["began after the poll", "begin", [notice("a", "10:06", null)], null],
    [
      "began one after the other",
      "begin",
      [notice("a", "09:58", null), notice("b", "10:02", null), notice("c", "10:04", null)],
      "10:02",
    ],
    ["ended between the two", "end", [notice("a", "08:00", "10:03")], "10:03"],
    [
      "ended one after the other",
      "end",
      [notice("a", "08:00", "10:04"), notice("b", "08:10", "10:01")],
      "10:04",
    ],
    ["ended before the reading", "end", [notice("a", "08:00", "09:59")], null],
    ["ended after the poll", "end", [notice("a", "08:00", "10:06")], null],
    ["began when the incident ended", "end", [notice("a", "10:03", null)], null],
    ["don’t exist", "begin", [], null],
  ])("notices that %s", (_, change, notices, expected) => {
    expect(timeOf(change, notices, at("10:00"))).toBe(expected && at(expected));
    expect(timeOf(change, notices, null)).toBeNull();
  });
});

test("an incident is confirmed when its status page wrote about it", () => {
  const incident = { openedAt: at("10:00"), closedAt: at("11:00") };
  const confirmed = (
    notices: PageNotice[],
    readAt: string | null,
    { page = "acme", watchedFrom = "08:00" } = {},
  ) =>
    isConfirmed(
      incident,
      COMPONENTS,
      notices,
      new Map([
        [page, { readAt: readAt === null ? null : at(readAt), watchedFrom: at(watchedFrom) }],
      ]),
    );
  const during = notice("during", "10:05", "10:40", ["chat"]);
  expect(confirmed([during], "10:10")).toBe(true);
  expect(confirmed([notice("before", "08:00", "09:00")], "10:10")).toBe(false);
  expect(confirmed([notice("other product", "10:05", null, ["search"])], "10:10")).toBe(false);
  expect(confirmed([], "09:55")).toBeNull();
  expect(confirmed([], null)).toBeNull();
  expect(confirmed([], "10:10", { page: "other" })).toBeNull();
  expect(confirmed([], "11:10", { watchedFrom: "11:00" })).toBe(false);
  expect(confirmed([], "11:10", { watchedFrom: "11:01" })).toBeNull();
  expect(confirmed([during], "11:10", { watchedFrom: "11:01" })).toBe(true);
  expect(confirmed([during], "09:55")).toBe(true);
});

test.each([
  ["aws", "aws-us-east-1", "aws/virginia-outage.xml", "2025-10-20T07:15:00.000Z"],
  ["aws", "aws-us-west-2-ec2", "aws/ec2-oregon-resolved.xml", "2026-11-06T22:55:00.000Z"],
  ["azure", "azure", "azure/dns-outage.xml", "2026-12-14T15:50:00.000Z"],
] as const)("the feed of %s confirms its trouble on %s", (platform, page, path, openedAt) => {
  const notices = HISTORY_READERS[platform](capture(path)).map((one) => ({ ...one, page }));
  const components = componentsBehind(SEED_CATALOG).get(platform) ?? [];
  const during = { openedAt, closedAt: null };
  const before = { openedAt: "2025-01-01T00:00:00.000Z", closedAt: "2025-01-01T01:00:00.000Z" };
  const reads = new Map([[page, { readAt: openedAt, watchedFrom: before.openedAt }]]);
  const confirmed = [during, before].map((one) => isConfirmed(one, components, notices, reads));
  expect(confirmed).toEqual([true, false]);
});
