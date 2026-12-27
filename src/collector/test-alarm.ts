import { inNewYork, newYork } from "./digest.ts";
import { ALARM_PREFIX, send, type Mail } from "./mail.ts";
import { takeSlot } from "./sends.ts";

/** Sends an email the way the alarms go out, at once. */
export async function sendTestAlarm(db: D1Database, mail: Mail, now: Date): Promise<void> {
  if (!(await takeSlot(db, "test alarm", now))) throw new Error("The budget for emails is spent.");
  const at = now.toISOString();
  await send(mail, `test-alarm-${at}`, {
    subject: `${ALARM_PREFIX}test, ${newYork(now).day}`,
    text: `Test alarm\nSent ${inNewYork(at)}`,
  });
}
