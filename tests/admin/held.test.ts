import { createScheduledController } from "cloudflare:test";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import entry from "../../src/admin/index.ts";
import { MONTHLY_GUARD } from "../../src/collector/sends.ts";
import config from "../../wrangler.admin.jsonc?raw";
import { DB, rows } from "../collector/database.ts";
import { MESSAGE, PAYLOADS } from "../pages/messages.ts";
import { reading, store, submitted } from "./submissions.ts";
import { ENV } from "./visit.ts";

interface Email {
  subject: string;
  text: string;
  to: string[];
}

/** The emails that went out, each with its key. */
let sent: { key: string | null; email: Email }[];
/** What the mail service answers next. After these it takes every email. */
let answers: number[];
beforeEach(() => {
  sent = [];
  answers = [];
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.stubGlobal("fetch", (_url: string, { headers, body }: RequestInit) => {
    const key = new Headers(headers).get("idempotency-key");
    sent.push({ key, email: JSON.parse(body as string) as Email });
    return Promise.resolve(
      Response.json({ id: `email-${String(sent.length)}` }, { status: answers.shift() ?? 200 }),
    );
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

/** A run of the admin's job in the night of December 28, 2026, UTC. */
async function run(time: string): Promise<void> {
  const scheduledTime = new Date(`2026-12-28T${time}Z`);
  vi.setSystemTime(scheduledTime);
  const env = { ...ENV, ...reading(), RESEND_API_KEY: "test-key", CONTACT_TO: "owner@example.com" };
  await entry.scheduled(createScheduledController({ cron: "20 * * * *", scheduledTime }), env);
}
const held = (id: string, at: string, content: unknown = MESSAGE) => ({
  id,
  at,
  content,
  stage: "Held",
  held: true,
});
const waiting = () =>
  submitted<{ id: string }>("SELECT id FROM submissions WHERE held = 1 ORDER BY id");

test("the first run after midnight sends the messages that wait, as one email", async () => {
  await store(
    held("a", "2026-12-27T23:59:59.000Z", { ...MESSAGE, subject: "Second", company: "" }),
    held("b", "2026-12-27T04:30:00.000Z"),
    { id: "sent", at: "2026-12-27T12:00:00.000Z" },
    held("today", "2026-12-28T00:00:00.000Z"),
  );
  await run("00:20:00.000");
  expect(sent).toHaveLength(1);
  expect(sent[0]?.key).toBe("held-contact-2026-12-28");
  expect(sent[0]?.email.to).toEqual(["owner@example.com"]);
  expect(sent[0]?.email.subject).toBe(
    "Portfolio Contact Request: 2 held messages, Dec 26 to Dec 27",
  );
  expect(sent[0]?.email.text).toBe(`Platform engineering role
Dec 26, 11:30 PM EST
From: Jordan Lee, jordan[@]example[.]com
Company: Example Labs
Reason: A role you’re hiring for

Hello,

Is there a good time to talk this week?

----------

Second
Dec 27, 6:59 PM EST
From: Jordan Lee, jordan[@]example[.]com
Reason: A role you’re hiring for

Hello,

Is there a good time to talk this week?`);
  expect(await waiting()).toEqual([{ id: "today" }]);
  const mailed = { stage: "Emailed", updated_at: "2026-12-28T00:20:00.000Z", email_id: "email-1" };
  expect(
    await submitted("SELECT id, stage, updated_at, email_id FROM requests ORDER BY id"),
  ).toEqual([
    { id: "a", ...mailed },
    { id: "b", ...mailed },
    { id: "sent", stage: "Delivered", updated_at: "2026-12-27T12:00:00.000Z", email_id: null },
    { id: "today", stage: "Held", updated_at: "2026-12-28T00:00:00.000Z", email_id: null },
  ]);
  expect(await rows("SELECT * FROM sends")).toEqual([
    { day: "2026-12-28", class: "held contact", count: 1 },
  ]);
});

test("one message has its own number and one day", async () => {
  await store(held("a", "2026-12-27T12:00:00.000Z"));
  await run("00:20:00.000");
  expect(sent[0]?.email.subject).toBe("Portfolio Contact Request: 1 held message, Dec 27");
});

test("nothing goes out while no message waits", async () => {
  await store({ id: "sent", at: "2026-12-27T12:00:00.000Z" });
  await run("00:20:00.000");
  expect(sent).toEqual([]);
  expect(await rows("SELECT * FROM sends")).toEqual([]);
});

test("a send that fails is tried again in the next hour, with the same slot, key and words", async () => {
  answers = [500];
  await store(held("a", "2026-12-27T12:00:00.000Z"));
  await expect(run("00:20:00.000")).rejects.toThrow("The mail service answered HTTP 500.");
  expect(await waiting()).toEqual([{ id: "a" }]);
  await run("01:20:00.000");
  await run("02:20:00.000");
  expect(sent).toHaveLength(2);
  expect(sent[1]).toEqual(sent[0]);
  expect(await waiting()).toEqual([]);
  expect(await rows("SELECT count FROM sends")).toEqual([{ count: 1 }]);
});

test("the messages wait on while the month has no email left", async () => {
  await DB.prepare("INSERT INTO sends VALUES ('2026-12-01', 'contact', ?)")
    .bind(MONTHLY_GUARD)
    .run();
  await store(held("a", "2026-12-27T12:00:00.000Z"));
  await run("00:20:00.000");
  expect(sent).toEqual([]);
  expect(await waiting()).toEqual([{ id: "a" }]);
});

test("the email has 50 messages in full and counts the rest", async () => {
  await store(
    ...Array.from({ length: 53 }, (_, index) => ({
      ...held(`id ${String(index)}`, `2026-12-27T12:${String(index).padStart(2, "0")}:00.000Z`),
      ...(index > 0 && { envelope: "" }),
    })),
  );
  await run("00:20:00.000");
  const [{ email } = { email: { subject: "", text: "" } }] = sent;
  expect(email.subject).toBe("Portfolio Contact Request: 53 held messages, Dec 27");
  expect(email.text.match(/^No data$/gm)).toHaveLength(49);
  expect(email.text).toMatch(/\n\n3 more$/);
  expect(await waiting()).toEqual([]);
});

test("the job runs every hour, once the messages of the last day have had 20 minutes", () => {
  expect(config).toContain('"crons": ["20 * * * *"]');
});

test.each(Object.keys(MESSAGE))("no mail app finds a link in the field %s", async (field) => {
  await store(
    ...PAYLOADS.map((payload, index) =>
      held(`p${String(index)}`, `2026-12-27T13:${String(index).padStart(2, "0")}:00.000Z`, {
        ...MESSAGE,
        [field]: payload,
      }),
    ),
  );
  await run("00:20:00.000");
  const [{ email } = { email: { subject: "", text: "" } }] = sent;
  expect(email.subject).toBe(
    `Portfolio Contact Request: ${String(PAYLOADS.length)} held messages, Dec 27`,
  );
  expect(email.text.split("\n\n----------\n\n")).toHaveLength(PAYLOADS.length);
  expect(email.text).not.toMatch(/[a-z]\.com|[a-z]@[a-z]|:\/\/|555-0100/);
  expect(email.text.isWellFormed()).toBe(true);
});
