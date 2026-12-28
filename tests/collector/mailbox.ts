interface Sent {
  key: string | null;
  body: { to: string[]; subject: string; text: string };
}

/** A mail service that answers with the given statuses in turn, then with 200. */
export function mailbox(...statuses: number[]) {
  const sent: Sent[] = [];
  const fetch = (_url: string, init: RequestInit) => {
    const key = new Headers(init.headers).get("idempotency-key");
    sent.push({ key, body: JSON.parse(init.body as string) as Sent["body"] });
    return Promise.resolve(new Response("{}", { status: statuses.shift() ?? 200 }));
  };
  return { sent, mail: { fetch, apiKey: "test-key", recipient: "owner@example.com" } };
}
