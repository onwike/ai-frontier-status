import { afterEach, expect, test, vi } from "vitest";
import * as time from "../../src/pages/time.ts";

const NEW_YORK = { now: new Date("2026-12-17T18:30:00Z"), zone: "America/New_York" };

afterEach(() => vi.restoreAllMocks());

/** The forms before their first reader. */
function unread(): Promise<typeof time> {
  vi.resetModules();
  return import("../../src/pages/time.ts");
}

/** Hands out each new format after a change. */
function formatsFrom(change: (format: Intl.DateTimeFormat) => Intl.DateTimeFormat) {
  const { DateTimeFormat } = Intl;
  return vi.spyOn(Intl, "DateTimeFormat").mockImplementation(function (...given) {
    return change(new DateTimeFormat(...given));
  });
}

test("every form reads in the zone of the reader", () => {
  const at = new Date("2026-12-17T18:14:00Z");
  const forms = [time.timeOf, time.dateOf, time.dateAndTimeOf, time.fullTimeOf, time.hourOf];
  expect(forms.map((form) => form(at, NEW_YORK))).toEqual([
    "1:14 PM",
    "Dec 17",
    "Dec 17, 1:14 PM",
    "Dec 17, 2026, 1:14 PM",
    "Thu 1 PM",
  ]);
  expect(time.monthOf(at, NEW_YORK)).toBe("Dec 2026");
  expect(time.dateAndTimeOf(at, { ...NEW_YORK, zone: "Asia/Tokyo" })).toBe("Dec 18, 3:14 AM");
  expect(time.momentOf(NEW_YORK)).toBe("Thursday, December 17 · 1:30 PM EST");
});

test("the times of one reader share a format, and the next zone gets its own", async () => {
  const at = new Date("2026-12-17T18:14:00Z");
  const { timeOf } = await unread();
  const made = formatsFrom((format) => format);
  const zones = ["Asia/Tokyo", "Asia/Tokyo", "Asia/Tokyo", "Europe/Paris", "Asia/Tokyo"];
  const times = zones.map((zone) => timeOf(at, { ...NEW_YORK, zone }));
  expect(times).toEqual(["3:14 AM", "3:14 AM", "3:14 AM", "7:14 PM", "3:14 AM"]);
  expect(made).toHaveBeenCalledTimes(3);
});

test("a time from another year has its year", () => {
  const [last, next] = ["2025-10-03T15:05:00Z", "2027-01-01T04:59:00Z"].map((at) => new Date(at));
  if (last === undefined || next === undefined) throw new Error("There are two times.");
  const forms = [time.dateAndTimeOf, time.sinceOf, time.whenOf];
  expect(forms.map((form) => form(last, NEW_YORK))).toEqual(
    forms.map(() => "Oct 3, 2025, 11:05 AM"),
  );
  expect(time.dateAndTimeOf(next, NEW_YORK)).toBe("Dec 31, 11:59 PM");
});

test("a date and its time read the same in a browser that joins them with “at”", async () => {
  const { dateAndTimeOf, sinceOf, whenOf } = await unread();
  formatsFrom((format) => {
    const write = format.format.bind(format);
    const value = (at: Date) => write(at).replace(/, (?=\d+:)/, " at ");
    return Object.defineProperty(format, "format", { value });
  });
  const [night, last] = [new Date("2026-12-17T03:40:00Z"), new Date("2025-10-03T15:05:00Z")];
  for (const form of [dateAndTimeOf, sinceOf, whenOf]) {
    expect(form(night, NEW_YORK)).toBe("Dec 16, 10:40 PM");
    expect(form(last, NEW_YORK)).toBe("Oct 3, 2025, 11:05 AM");
  }
});

test("today is the day of the reader", () => {
  const lateYesterday = new Date("2026-12-17T04:59:00Z");
  const today = new Date("2026-12-17T05:00:00Z");
  expect(time.whenOf(lateYesterday, NEW_YORK)).toBe("Dec 16, 11:59 PM");
  expect(time.whenOf(today, NEW_YORK)).toBe("12:00 AM today");
  expect(time.sinceOf(lateYesterday, NEW_YORK)).toBe("Dec 16, 11:59 PM");
  expect(time.sinceOf(today, NEW_YORK)).toBe("12:00 AM");
  expect(time.whenOf(lateYesterday, { ...NEW_YORK, zone: "UTC" })).toBe("4:59 AM today");
  const yearAgo = new Date("2025-12-17T18:30:00Z");
  expect(time.whenOf(yearAgo, NEW_YORK)).toBe("Dec 17, 2025, 1:30 PM");
});

test("an age counts seconds, then minutes, and from two hours on hours and days", () => {
  const ago = (seconds: number) =>
    time.agoOf(new Date(NEW_YORK.now.getTime() - seconds * 1000), NEW_YORK);
  expect([-3, 0, 41, 119, 120, 1_379, 7_199, 7_200, 264_120].map(ago)).toEqual([
    "0 s ago",
    "0 s ago",
    "41 s ago",
    "119 s ago",
    "2 min ago",
    "22 min ago",
    "119 min ago",
    "2 h ago",
    "3 d 1 h ago",
  ]);
});

test.each([
  [20, "1 min"],
  [26 * 60, "26 min"],
  [60 * 60, "1 h"],
  [200 * 60, "3 h 20 min"],
  [24 * 60 * 60 + 5 * 60, "1 d"],
  [164.6 * 60 * 60, "6 d 20 h"],
])("%d seconds are %s", (seconds, text) => {
  expect(time.lengthOf(seconds * 1000)).toBe(text);
});
