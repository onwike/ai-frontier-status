import type { GatherOptions } from "./gather.ts";

const TIMEOUT_MS = 10_000;

/** What every alarm's subject begins with. */
export const ALARM_PREFIX = "AI Frontier Status Alarm: ";

/** The account at the mail service, and who gets its emails. */
export interface Mail {
  fetch: GatherOptions["fetch"];
  apiKey: string;
  recipient: string;
}

export interface Email {
  subject: string;
  text: string;
}

/** Hands an email to the mail service, which sends one for a key, however often a failed run tries again. */
export async function send(mail: Mail, key: string, email: Email): Promise<void> {
  const response = await mail.fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      authorization: `Bearer ${mail.apiKey}`,
      "content-type": "application/json",
      "idempotency-key": key,
    },
    body: JSON.stringify({
      from: "AI Frontier Status <onboarding@resend.dev>",
      to: [mail.recipient],
      ...email,
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  await response.body?.cancel();
  if (!response.ok) throw new Error(`The mail service answered HTTP ${String(response.status)}.`);
}
