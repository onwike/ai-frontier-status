import { expect, test } from "vitest";
import { sendLogReports, writeLogReport } from "../../src/collector/log-report.ts";
import { scanLogs } from "../../src/collector/log-scan.ts";
import { expireRows } from "../../src/collector/retention.ts";
import { MONTHLY_GUARD } from "../../src/collector/sends.ts";
import { PAYLOADS } from "../pages/messages.ts";
import { DB, rows } from "./database.ts";
import { entry, logsWith, WORKERS } from "./logs.ts";
import { mailbox } from "./mailbox.ts";

/** The first run of the scan on a day of December 2026, or one so many minutes later. */
const at = (day: number, minutes = 0) => new Date(Date.UTC(2026, 11, day, 11, 14 + minutes));
/** Scans logs that hold the given texts. */
const scan = (time: Date, ...entries: object[]) =>
  scanLogs(DB, logsWith(...entries.map((changes) => entry(changes))).logs, WORKERS, time);
/** Runs the whole job. */
async function report(time: Date, ...entries: object[]) {
  await scan(time, ...entries);
  await writeLogReport(DB, time);
}
const sends = () => rows("SELECT day, class, count FROM sends");

test("what is new goes out as one email, the errors first", async () => {
  const { sent, mail } = mailbox();
  await report(
    at(27),
    { count: 1234 },
    {
      worker: WORKERS.admin,
      level: "error",
      words: "https://example.com didn't answer.\n    at ask (file:///bundle/index.js:1:2)",
      count: 1,
      firstAt: "2026-12-27 10:35:09.587",
    },
  );
  await sendLogReports(DB, mail);
  expect(sent).toEqual([
    {
      key: "log-scan-2026-12-27",
      body: {
        from: "AI Frontier Status <onboarding@resend.dev>",
        to: ["owner@example.com"],
        subject: "AI Frontier Status Log Scan: two new entries, 2026-12-27",
        text: `https[:]//example[.]com didn't answer.
error in ai-frontier-status-admin, one time
Dec 27, 5:35 AM EST

There is no page data yet.
warning in ai-frontier-status, 1,234 times
Dec 26, 1:04 PM EST to Dec 27, 5:35 AM EST`,
      },
    },
  ]);
  expect(await sends()).toEqual([{ day: "2026-12-27", class: "log scan", count: 1 }]);
});

test("what an email has carried isn't new, until 30 days without it have passed", async () => {
  const { sent, mail } = mailbox();
  await report(at(27), {});
  await report(at(28), { lastAt: "2026-12-28 10:35:09.587" });
  await sendLogReports(DB, mail);
  expect(sent).toHaveLength(1);
  expect(sent[0]?.body.subject).toBe("AI Frontier Status Log Scan: one new entry, 2026-12-27");
  expect(await sends()).toHaveLength(1);
  await expireRows(DB, at(28 + 31));
  await report(at(28 + 31), {});
  await sendLogReports(DB, mail);
  expect(sent).toHaveLength(2);
});

test("a day has one email, and what its second run finds waits for the next one", async () => {
  const { sent, mail } = mailbox();
  await report(at(27), {});
  await sendLogReports(DB, mail);
  await report(at(27, 30), {}, { level: "error" });
  await sendLogReports(DB, mail);
  expect(sent).toHaveLength(1);
  await report(at(28));
  await sendLogReports(DB, mail);
  expect(sent[1]).toMatchObject({
    key: "log-scan-2026-12-28",
    body: { text: expect.stringContaining("error in") as string },
  });
  expect(sent[1]?.body.text).not.toContain("warning");
});

test("an email keeps its key and its words until the mail service has taken it", async () => {
  const { sent, mail } = mailbox(500, 500);
  await report(at(27), {});
  await expect(sendLogReports(DB, mail)).rejects.toThrow("HTTP 500");
  await report(at(28), { count: 7, lastAt: "2026-12-28 10:35:09.587" }, { level: "error" });
  await expect(sendLogReports(DB, mail)).rejects.toThrow("HTTP 500");
  await sendLogReports(DB, mail);
  await sendLogReports(DB, mail);
  const [first, second, third, next, ...others] = sent;
  expect([second, third]).toEqual([first, first]);
  expect(next).toMatchObject({
    key: "log-scan-2026-12-28",
    body: { subject: "AI Frontier Status Log Scan: one new entry, 2026-12-28" },
  });
  expect(others).toEqual([]);
});

test("an entry that is saved while the email is written is still new", async () => {
  const { sent, mail } = mailbox();
  await scan(at(27), {});
  const slow = {
    prepare: (query: string) => DB.prepare(query),
    batch: async (statements: D1PreparedStatement[]) => {
      await scan(at(27), { level: "error" });
      return DB.batch(statements);
    },
  };
  await writeLogReport(slow as unknown as D1Database, at(27));
  await writeLogReport(DB, at(28));
  await sendLogReports(DB, mail);
  expect(sent.map(({ body }) => body.text.split(" in ")[0])).toEqual([
    "There is no page data yet.\nwarning",
    "There is no page data yet.\nerror",
  ]);
});

test("nothing goes out while nothing is new, or while the month has no email left", async () => {
  const { sent, mail } = mailbox();
  await report(at(26));
  expect(await sends()).toEqual([]);
  await DB.prepare("INSERT INTO sends VALUES ('2026-12-27', 'contact', ?)")
    .bind(MONTHLY_GUARD)
    .run();
  await report(at(27), {});
  await sendLogReports(DB, mail);
  expect(sent).toEqual([]);
  await report(new Date("2027-01-01T11:14:00Z"));
  await sendLogReports(DB, mail);
  expect(sent).toHaveLength(1);
});

test("the email has 50 entries in full and counts the rest", async () => {
  const { sent, mail } = mailbox();
  const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
  await report(
    at(27),
    ...["on", "off"].flatMap((word) => letters.map((name) => ({ words: name + word }))),
  );
  await report(at(28));
  await sendLogReports(DB, mail);
  expect(sent).toHaveLength(1);
  const { subject = "", text = "" } = sent[0]?.body ?? {};
  expect(subject).toBe("AI Frontier Status Log Scan: 52 new entries, 2026-12-27");
  expect(text.match(/^warning in .*$/gm)).toHaveLength(50);
  expect(text).toMatch(/\n\ntwo more$/);
});

test("no mail app finds a link in what a Worker has logged", async () => {
  const { sent, mail } = mailbox();
  const entries = PAYLOADS.map((words, index) => ({
    words: String.fromCharCode(65 + index) + words,
  }));
  await report(at(27), ...entries);
  await sendLogReports(DB, mail);
  const { text = "" } = sent[0]?.body ?? {};
  expect(text.split("\n\n")).toHaveLength(PAYLOADS.length);
  expect(text).not.toMatch(/[a-z]\.com|[a-z]@[a-z]|:\/\/|555-0100|\u202e|\0/);
  expect(text.isWellFormed()).toBe(true);
  expect(text.split("\n\n").every((part) => part.split("\n").length === 3)).toBe(true);
});
