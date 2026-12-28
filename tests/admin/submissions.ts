import { env } from "cloudflare:workers";
import { beforeAll, beforeEach } from "vitest";
import "../collector/database.ts";
import { MESSAGE } from "../pages/messages.ts";
import { makeSeal, seal, TABLES } from "./envelope.ts";

/** The database of the contact Worker. */
export const { SUBMISSIONS } = env as unknown as { SUBMISSIONS: D1Database };

let keys: Awaited<ReturnType<typeof makeSeal>>;
beforeAll(async () => {
  keys = await makeSeal();
});
beforeEach(() => SUBMISSIONS.batch(TABLES.map((table) => SUBMISSIONS.prepare(table))));

/** What the admin needs to read the submissions. */
export const reading = () => ({ SUBMISSIONS, SUBMISSIONS_PRIVATE_KEY: keys.privateKey });

interface Stored {
  id: string;
  at: string;
  /** Null for a request without a message. */
  content?: unknown;
  envelope?: string;
  standIn?: string;
  stage?: string;
  count?: number;
  note?: string | null;
}

/** Stores requests with their messages as the contact Worker does. */
export async function store(...all: readonly Stored[]): Promise<void> {
  const statements = await Promise.all(
    all.map(
      async ({
        id,
        at,
        content = MESSAGE,
        standIn = "Dave",
        stage = "Delivered",
        count = 1,
        note = null,
        ...rest
      }) => {
        const request = SUBMISSIONS.prepare(
          `INSERT INTO requests (id, received_at, stand_in, stage, count, note)
           VALUES (?, ?, ?, ?, ?, ?)`,
        ).bind(id, at, standIn, stage, count, note);
        if (content === null) return [request];
        const envelope = rest.envelope ?? (await seal(content, keys.publicKey));
        return [
          request,
          SUBMISSIONS.prepare(
            "INSERT INTO submissions (id, received_at, envelope) VALUES (?, ?, ?)",
          ).bind(id, at, envelope),
        ];
      },
    ),
  );
  await SUBMISSIONS.batch(statements.flat());
}

export const submitted = async <T>(query: string): Promise<T[]> =>
  (await SUBMISSIONS.prepare(query).all<T>()).results;
