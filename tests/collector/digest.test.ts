import { describe, expect, test } from "vitest";
import { sendDigest } from "../../src/collector/digest.ts";
import { sendTestAlarm } from "../../src/collector/test-alarm.ts";
import { watch, type Alarm } from "../../src/collector/watchdog.ts";
import { DAILY_BUDGET } from "../../src/domain/sends.ts";
import { DIGEST_HOURS } from "../../src/domain/settings.ts";
import { SEED_CATALOG } from "../../src/seed-catalog.ts";
import { DB, rows, setting } from "./database.ts";
import { mailbox } from "./mailbox.ts";

/** A time in New York on a day of December 2026, five hours behind UTC. */
const newYork = (day: number, hour: number, minute = 2) =>
  new Date(Date.UTC(2026, 11, day, hour + 5, minute));
const RUNBOOKS = "https://github.com/onwike/ai-frontier-status/blob/main/docs/runbooks";
const raise = (subject: string, at: Date, cleared: Date | null = null, kind = "stale source") =>
  DB.prepare("INSERT INTO alarms (kind, subject, raised_at, cleared_at) VALUES (?, ?, ?, ?)")
    .bind(kind, subject, at.toISOString(), cleared?.toISOString() ?? null)
    .run();

test("jobs that stand still all night go into the next digest, once each", async () => {
  const { sent, mail } = mailbox();
  for (let hour = 1; hour <= 12; hour += 1) {
    await watch(DB, SEED_CATALOG, newYork(27, hour));
    await sendDigest(DB, mail, SEED_CATALOG, newYork(27, hour));
  }
  const raised = (job: string, hour: number) =>
    `Overdue job, ${job}\nRaised Dec 27, ${String(hour)}:02 AM EST, still open\nRunbook: ${RUNBOOKS}/overdue-job.md`;
  expect(sent).toHaveLength(1);
  expect(sent[0]?.body).toMatchObject({
    to: ["owner@example.com"],
    subject: "AI Frontier Status Alarm: six alarms, 2026-12-27",
    text: [
      raised("Poller", 2),
      raised("Probes", 2),
      raised("Summarizer", 2),
      raised("Processor time", 5),
      raised("Real-request probes", 5),
      raised("Spending", 5),
    ].join("\n\n"),
  });
});

test("a job above its budget goes into the next digest", async () => {
  const { sent, mail } = mailbox();
  await DB.prepare("INSERT INTO processor_time VALUES ('poll', 288, 1001, '')").run();
  await watch(DB, SEED_CATALOG, newYork(27, 7, 57));
  await sendDigest(DB, mail, SEED_CATALOG, newYork(27, 8));
  expect(sent[0]?.body).toMatchObject({
    subject: "AI Frontier Status Alarm: one alarm, 2026-12-27",
    text: `Slow job, Poller\nRaised Dec 27, 7:57 AM EST, still open\nRunbook: ${RUNBOOKS}/slow-job.md`,
  });
});

test("the email links the runbook of each alarm", async () => {
  const { sent, mail } = mailbox();
  const kinds: Alarm["kind"][] = ["missing source", "overdue job", "stale source"];
  const raised = newYork(27, 1).toISOString();
  await DB.batch(
    kinds.map((kind) =>
      DB.prepare("INSERT INTO alarms (kind, subject, raised_at) VALUES (?, 'a', ?)").bind(
        kind,
        raised,
      ),
    ),
  );
  await sendDigest(DB, mail, SEED_CATALOG, newYork(27, 8));
  const pages = [...(sent[0]?.body.text.matchAll(/^Runbook: (.+)$/gm) ?? [])].map(
    ([, page]) => page,
  );
  expect(pages).toEqual([
    `${RUNBOOKS}/missing-source.md`,
    `${RUNBOOKS}/overdue-job.md`,
    `${RUNBOOKS}/stale-source.md`,
  ]);
});

test("there is a runbook for each kind of alarm, and each says what to check and what to do", () => {
  const kinds: Record<Alarm["kind"], string> = {
    "missing component": "missing-component.md",
    "missing source": "missing-source.md",
    "overdue job": "overdue-job.md",
    "slow job": "slow-job.md",
    "stale source": "stale-source.md",
  };
  const pages = import.meta.glob<string>("../../docs/runbooks/*.md", {
    query: "?raw",
    import: "default",
    eager: true,
  });
  expect(Object.keys(pages)).toEqual(
    Object.values(kinds).map((page) => `../../docs/runbooks/${page}`),
  );
  for (const page of Object.values(pages)) {
    expect(page).toMatch(/^# .+\n\n.+\n\n## What to check\n\n1\. [^]+\n\n## What to do\n\n- /);
  }
});

test("a source has the name that the site has for it, or its address once the catalog has none", async () => {
  const { sent, mail } = mailbox();
  const { "google-cloud": google, cloudflare } = SEED_CATALOG.pages;
  const gone = "https://status.example.com/feed.json";
  await raise(google?.feeds[0]?.url ?? "", newYork(27, 1), null, "missing source");
  await raise(cloudflare?.history?.url ?? "", newYork(27, 2));
  await raise(gone, newYork(27, 3));
  await sendDigest(DB, mail, SEED_CATALOG, newYork(27, 8));
  expect(sent[0]?.body.text).toBe(
    [
      `Missing source, Google Cloud\nRaised Dec 27, 1:02 AM EST, still open\nRunbook: ${RUNBOOKS}/missing-source.md`,
      `Stale source, Cloudflare\nRaised Dec 27, 2:02 AM EST, still open\nRunbook: ${RUNBOOKS}/stale-source.md`,
      `Stale source, ${gone}\nRaised Dec 27, 3:02 AM EST, still open\nRunbook: ${RUNBOOKS}/stale-source.md`,
    ].join("\n\n"),
  );
});

test("alarms that read the same stand in the email once, and count once", async () => {
  const { sent, mail } = mailbox();
  const { "aws-us-east-1": east, "aws-us-west-2": west } = SEED_CATALOG.pages;
  for (const page of [east, west]) await raise(page?.feeds[0]?.url ?? "", newYork(27, 1));
  await sendDigest(DB, mail, SEED_CATALOG, newYork(27, 8));
  expect(sent[0]?.body).toMatchObject({
    subject: "AI Frontier Status Alarm: one alarm, 2026-12-27",
    text: `Stale source, AWS\nRaised Dec 27, 1:02 AM EST, still open\nRunbook: ${RUNBOOKS}/stale-source.md`,
  });
});

test("a component that is missing stays out of the email", async () => {
  const { sent, mail } = mailbox();
  await DB.prepare(
    "INSERT INTO alarms (kind, subject, raised_at) VALUES ('missing component', 'a', ?)",
  )
    .bind(newYork(27, 1).toISOString())
    .run();
  await sendDigest(DB, mail, SEED_CATALOG, newYork(27, 8));
  expect(sent).toHaveLength(0);
});

test("nothing goes out before 8 in the morning in New York, in winter and in summer", async () => {
  const { sent, mail } = mailbox();
  await raise("a", newYork(27, 1));
  await sendDigest(DB, mail, SEED_CATALOG, newYork(27, 7, 57));
  await sendDigest(DB, mail, SEED_CATALOG, new Date("2027-07-01T11:57:00Z"));
  expect(sent).toHaveLength(0);
  await sendDigest(DB, mail, SEED_CATALOG, new Date("2027-07-01T12:02:00Z"));
  expect(sent).toHaveLength(1);
});

test("a day without an alarm sends nothing, and a later alarm waits for the next day", async () => {
  const { sent, mail } = mailbox();
  await sendDigest(DB, mail, SEED_CATALOG, newYork(27, 8));
  await raise("a", newYork(27, 9));
  await sendDigest(DB, mail, SEED_CATALOG, newYork(27, 10));
  expect(sent).toHaveLength(0);
  await sendDigest(DB, mail, SEED_CATALOG, newYork(28, 8));
  expect(sent.map(({ body }) => body.subject)).toEqual([
    "AI Frontier Status Alarm: one alarm, 2026-12-28",
  ]);
});

test("a send that fails is tried again with the same words and the same key", async () => {
  const { sent, mail } = mailbox(500);
  await raise("a", newYork(27, 1), newYork(27, 2));
  await raise("b", newYork(27, 3));
  await expect(sendDigest(DB, mail, SEED_CATALOG, newYork(27, 8))).rejects.toThrow("HTTP 500");
  await DB.prepare("UPDATE alarms SET cleared_at = ? WHERE subject = 'b'")
    .bind(newYork(27, 8, 5).toISOString())
    .run();
  await sendDigest(DB, mail, SEED_CATALOG, newYork(27, 8, 7));
  await sendDigest(DB, mail, SEED_CATALOG, newYork(27, 8, 12));
  expect(sent).toHaveLength(2);
  expect(sent[1]).toEqual(sent[0]);
  expect(sent[0]?.body.text).toBe(
    `Stale source, a\nRaised Dec 27, 1:02 AM EST, cleared Dec 27, 2:02 AM EST\nRunbook: ${RUNBOOKS}/stale-source.md\n\n` +
      `Stale source, b\nRaised Dec 27, 3:02 AM EST, still open\nRunbook: ${RUNBOOKS}/stale-source.md`,
  );
  expect(await rows("SELECT day, class, count FROM sends")).toEqual([
    { day: "2026-12-27", class: "alarm", count: 1 },
  ]);
});

test("a digest that never went out hands its alarms to the next day's, and one email goes out", async () => {
  const { sent, mail } = mailbox(422, 422, 422);
  await raise("a", newYork(26, 1));
  await expect(sendDigest(DB, mail, SEED_CATALOG, newYork(26, 8))).rejects.toThrow("HTTP 422");
  await expect(sendDigest(DB, mail, SEED_CATALOG, newYork(26, 18, 57))).rejects.toThrow("HTTP 422");
  // The mail service's day ends at 7 in the evening in New York.
  await sendDigest(DB, mail, SEED_CATALOG, newYork(26, 19));
  expect(sent).toHaveLength(2);
  await raise("b", newYork(27, 1));
  await expect(sendDigest(DB, mail, SEED_CATALOG, newYork(27, 8))).rejects.toThrow("HTTP 422");
  await sendDigest(DB, mail, SEED_CATALOG, newYork(27, 8, 7));
  await sendDigest(DB, mail, SEED_CATALOG, newYork(28, 8));
  expect(sent.map(({ key }) => key)).toEqual([
    ...["alarm-digest-2026-12-26", "alarm-digest-2026-12-26"],
    ...["alarm-digest-2026-12-27", "alarm-digest-2026-12-27"],
  ]);
  expect(sent[3]?.body.text).toMatch(/^Stale source, a\n.*\n.*\n\nStale source, b\n.*\n.*$/);
});

test("without a slot in the day's budget the digest waits for the next day", async () => {
  const { sent, mail } = mailbox();
  await raise("a", newYork(27, 1));
  await DB.prepare("INSERT INTO sends VALUES ('2026-12-27', 'alarm', 1)").run();
  await sendDigest(DB, mail, SEED_CATALOG, newYork(27, 8));
  expect(sent).toHaveLength(0);
  await sendDigest(DB, mail, SEED_CATALOG, newYork(28, 8));
  expect(sent).toHaveLength(1);
});

test("no digest goes out while the switch for alarm emails is off, and the next one has every alarm", async () => {
  const { sent, mail } = mailbox();
  await setting("alarm-emails", false);
  await raise("a", newYork(27, 1), newYork(27, 2));
  await sendDigest(DB, mail, SEED_CATALOG, newYork(27, 8));
  await raise("b", newYork(27, 9));
  await setting("alarm-emails", true);
  await sendDigest(DB, mail, SEED_CATALOG, newYork(27, 10));
  expect(sent).toHaveLength(1);
  expect(sent[0]?.body.text).toMatch(/^Stale source, a\n.*\n.*\n\nStale source, b\n.*\n.*$/);
});

test("the digest goes out at the hour that is set, and every hour on offer works all year", async () => {
  const { sent, mail } = mailbox();
  for (const [index, hour] of DIGEST_HOURS.entries()) {
    await setting("digest-hour", hour);
    for (const [month, offset] of [
      [0, 5],
      [6, 4],
    ] as const) {
      const at = (minute: number) =>
        new Date(Date.UTC(2027, month, 1 + index, hour + offset, minute));
      await raise(at(2).toISOString(), at(-10));
      sent.length = 0;
      await sendDigest(DB, mail, SEED_CATALOG, at(-3));
      expect(sent).toHaveLength(0);
      await sendDigest(DB, mail, SEED_CATALOG, at(2));
      expect(sent).toHaveLength(1);
    }
  }
});

describe("a test alarm", () => {
  test("goes out at once with the prefix of the alarms, however often somebody asks", async () => {
    const { sent, mail } = mailbox();
    await sendTestAlarm(DB, mail, newYork(27, 3));
    await sendTestAlarm(DB, mail, newYork(27, 3, 3));
    expect(sent[0]?.body).toMatchObject({
      to: ["owner@example.com"],
      subject: "AI Frontier Status Alarm: test, 2026-12-27",
      text: "Test alarm\nSent Dec 27, 3:02 AM EST",
    });
    expect(new Set(sent.map(({ key }) => key)).size).toBe(2);
    expect(await rows("SELECT class, count FROM sends")).toEqual([
      { class: "test alarm", count: 2 },
    ]);
  });

  test("goes out while the switch for alarm emails is off, and leaves the digest its slot", async () => {
    const { sent, mail } = mailbox();
    await setting("alarm-emails", false);
    await sendTestAlarm(DB, mail, newYork(27, 7));
    await setting("alarm-emails", true);
    await raise("a", newYork(27, 1));
    await sendDigest(DB, mail, SEED_CATALOG, newYork(27, 8));
    expect(sent).toHaveLength(2);
  });

  test("fails with what the mail service answered, or for want of a slot", async () => {
    const { sent, mail } = mailbox(401);
    await expect(sendTestAlarm(DB, mail, newYork(27, 3))).rejects.toThrow(
      "The mail service answered HTTP 401.",
    );
    await DB.prepare("UPDATE sends SET count = ?").bind(DAILY_BUDGET["test alarm"]).run();
    await expect(sendTestAlarm(DB, mail, newYork(27, 4))).rejects.toThrow(
      "The budget for emails is spent.",
    );
    expect(sent).toHaveLength(1);
  });
});
