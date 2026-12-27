import { expect, test } from "vitest";
import * as time from "../../src/pages/time.ts";

const NEW_YORK = { now: new Date("2026-12-17T18:30:00Z"), zone: "America/New_York" };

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

test("today is the day of the reader", () => {
  const lateYesterday = new Date("2026-12-17T04:59:00Z");
  const today = new Date("2026-12-17T05:00:00Z");
  expect(time.whenOf(lateYesterday, NEW_YORK)).toBe("Dec 16, 11:59 PM");
  expect(time.whenOf(today, NEW_YORK)).toBe("12:00 AM today");
  expect(time.sinceOf(lateYesterday, NEW_YORK)).toBe("Dec 16, 11:59 PM");
  expect(time.sinceOf(today, NEW_YORK)).toBe("12:00 AM");
  expect(time.whenOf(lateYesterday, { ...NEW_YORK, zone: "UTC" })).toBe("4:59 AM today");
});

test("an age counts seconds first and then minutes", () => {
  const ago = (seconds: number) =>
    time.agoOf(new Date(NEW_YORK.now.getTime() - seconds * 1000), NEW_YORK);
  expect([ago(-3), ago(0), ago(41), ago(119), ago(120), ago(1_379)]).toEqual([
    "0 s ago",
    "0 s ago",
    "41 s ago",
    "119 s ago",
    "2 min ago",
    "22 min ago",
  ]);
});
