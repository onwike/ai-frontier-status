import { describe, expect, test } from "vitest";
import { componentsBehind, noticesOn, type PageNotice } from "../../src/domain/notices.ts";
import { SEED_CATALOG } from "../../src/seed-catalog.ts";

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
