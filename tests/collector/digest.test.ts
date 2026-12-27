import { expect, test } from "vitest";
import { sendDigests } from "../../src/collector/digest.ts";
import { watch } from "../../src/collector/watchdog.ts";
import { SEED_CATALOG } from "../../src/seed-catalog.ts";
import { DB } from "./database.ts";

interface Sent {
  key: string | null;
  body: { to: string[]; subject: string; text: string };
}

/** A mail service that answers with the given statuses in turn, then with 200. */
function mailbox(...statuses: number[]) {
  const sent: Sent[] = [];
  const fetch = (_url: string, init: RequestInit) => {
    const key = new Headers(init.headers).get("idempotency-key");
    sent.push({ key, body: JSON.parse(init.body as string) as Sent["body"] });
    return Promise.resolve(new Response("{}", { status: statuses.shift() ?? 200 }));
  };
  return { sent, mail: { fetch, apiKey: "test-key", recipient: "owner@example.com" } };
}
/** A time in New York on a day of December 2026, five hours behind UTC. */
const newYork = (day: number, hour: number, minute = 2) =>
  new Date(Date.UTC(2026, 11, day, hour + 5, minute));
const raise = (subject: string, at: Date, cleared: Date | null = null) =>
  DB.prepare(
    "INSERT INTO alarms (kind, subject, raised_at, cleared_at) VALUES ('stale source', ?, ?, ?)",
  )
    .bind(subject, at.toISOString(), cleared?.toISOString() ?? null)
    .run();

test("a poll that is frozen all night puts exactly one alarm in the next digest", async () => {
  const { sent, mail } = mailbox();
  for (let hour = 1; hour <= 12; hour += 1) {
    await watch(DB, SEED_CATALOG, newYork(27, hour));
    await sendDigests(DB, mail, newYork(27, hour));
  }
  expect(sent).toHaveLength(1);
  expect(sent[0]?.body).toMatchObject({
    to: ["owner@example.com"],
    subject: "AI Frontier Status Alarm: 1 alarm, 2026-12-27",
  });
  expect(sent[0]?.body.text).toMatch(/^frozen poll: collector\nRaised \S+, still open$/);
});

test("nothing goes out before 8 in the morning in New York, in winter and in summer", async () => {
  const { sent, mail } = mailbox();
  await raise("a", newYork(27, 1));
  await sendDigests(DB, mail, newYork(27, 7, 57));
  await sendDigests(DB, mail, new Date("2027-07-01T11:57:00Z"));
  expect(sent).toHaveLength(0);
  await sendDigests(DB, mail, new Date("2027-07-01T12:02:00Z"));
  expect(sent).toHaveLength(1);
});

test("a day without an alarm sends nothing, and a later alarm waits for the next day", async () => {
  const { sent, mail } = mailbox();
  await sendDigests(DB, mail, newYork(27, 8));
  await raise("a", newYork(27, 9));
  await sendDigests(DB, mail, newYork(27, 10));
  expect(sent).toHaveLength(0);
  await sendDigests(DB, mail, newYork(28, 8));
  expect(sent).toHaveLength(1);
});

test("a send that fails is tried again with the same words and the same key", async () => {
  const { sent, mail } = mailbox(500);
  await raise("a", newYork(27, 1), newYork(27, 2));
  await raise("b", newYork(27, 3));
  await expect(sendDigests(DB, mail, newYork(27, 8))).rejects.toThrow("HTTP 500");
  await DB.prepare("UPDATE alarms SET cleared_at = ? WHERE subject = 'b'")
    .bind(newYork(27, 8, 5).toISOString())
    .run();
  await sendDigests(DB, mail, newYork(27, 8, 7));
  await sendDigests(DB, mail, newYork(27, 8, 12));
  expect(sent).toHaveLength(2);
  expect(sent[1]).toEqual(sent[0]);
  expect(sent[0]?.body.text).toContain("cleared 2026-12-27T07:02:00.000Z");
});
