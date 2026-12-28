import { inert } from "../domain/inert.ts";
import { parseJson, record } from "../domain/shape.ts";
import type { ConsoleData, Entry } from "../pages/console.ts";
import { COPY } from "../pages/copy.ts";
import type { Message } from "../pages/submissions.ts";
import { note, type Hand } from "./audit.ts";
import { bytesOf } from "./base64.ts";
import type { Env } from "./env.ts";

const ON_A_PAGE = 50;
const RSA = { name: "RSA-OAEP", hash: "SHA-256" };

interface Row {
  id: string;
  receivedAt: string;
  standIn: string;
  stage: string;
  envelope: string;
}

/** The newest submissions, or those that came before the given one. Null when nobody can read them. */
export async function readSubmissions(
  { SUBMISSIONS, SUBMISSIONS_PRIVATE_KEY }: Env,
  before: string | null,
): Promise<ConsoleData["submissions"]> {
  try {
    const { results } = await SUBMISSIONS.prepare(
      `SELECT id, submissions.received_at AS receivedAt, stand_in AS standIn, stage, envelope
       FROM submissions JOIN requests USING (id)
       WHERE ?1 IS NULL
         OR (submissions.received_at, id) < (SELECT received_at, id FROM requests WHERE id = ?1)
       ORDER BY submissions.received_at DESC, id DESC LIMIT ?2`,
    )
      .bind(before, ON_A_PAGE + 1)
      .all<Row>();
    const page = results.slice(0, ON_A_PAGE);
    return {
      list: await openAll(page, SUBMISSIONS_PRIVATE_KEY),
      more: results.length > page.length,
    };
  } catch (error) {
    console.error("The submissions can't be read.", error);
    return null;
  }
}

interface RequestRow {
  name: string;
  stage: string;
  count: number;
  note: string | null;
  at: string;
}

/** The newest requests without a message. */
export async function readRequests({ SUBMISSIONS }: Env): Promise<Entry[]> {
  const { entry } = COPY.console.submissions.requests;
  try {
    const { results } = await SUBMISSIONS.prepare(
      `SELECT name, stage, count, note, at FROM console_requests
       ORDER BY at DESC, id DESC LIMIT ?`,
    )
      .bind(ON_A_PAGE)
      .all<RequestRow>();
    return results.map((row) => ({
      subject: inert(row.name),
      detail: inert(entry(row.stage, row.count, row.note)),
      at: row.at,
    }));
  } catch (error) {
    console.error("The requests without a message can't be read.", error);
    return [];
  }
}

/** Notes a deletion in the audit, then deletes the message. Its line in the pipeline stays. */
export async function deleteSubmission(
  id: string,
  hand: Hand,
  { DB, SUBMISSIONS }: Env,
): Promise<void> {
  const found = await SUBMISSIONS.prepare("SELECT 1 FROM submissions WHERE id = ?")
    .bind(id)
    .first();
  if (found === null) return;
  await note(DB, hand, "submission", id, null).run();
  await SUBMISSIONS.prepare("DELETE FROM submissions WHERE id = ?").bind(id).run();
}

/** Adds to each envelope the message in it, or null when it doesn't open or holds no message. */
export async function openAll<Sealed extends { envelope: string }>(
  all: readonly Sealed[],
  privateKey: string,
): Promise<(Sealed & { message: Message | null })[]> {
  const key = await importKey(privateKey).catch(() => null);
  const opened = await Promise.all(
    all.map(async (one) => ({
      ...one,
      message: key && (await open(one.envelope, key).catch(() => null)),
    })),
  );
  if (opened.length > 0 && opened.every(({ message }) => message === null)) {
    console.error("SUBMISSIONS_PRIVATE_KEY opens no envelope.");
  }
  return opened;
}

const importKey = async (key: string): Promise<CryptoKey> =>
  crypto.subtle.importKey("pkcs8", bytesOf(key), RSA, false, ["unwrapKey"]);

async function open(envelope: string, privateKey: CryptoKey): Promise<Message> {
  const { subtle } = crypto;
  const { key, iv, data } = textsIn(envelope, ["key", "iv", "data"]);
  const algorithm = { name: "AES-GCM", iv: bytesOf(iv) };
  const opened = await subtle.unwrapKey("raw", bytesOf(key), privateKey, RSA, "AES-GCM", false, [
    "decrypt",
  ]);
  const text = new TextDecoder().decode(await subtle.decrypt(algorithm, opened, bytesOf(data)));
  return textsIn(text, ["name", "email", "company", "subject", "reason", "message"]);
}

/** The texts under these names in a JSON object. */
function textsIn<Name extends string>(json: string, names: readonly Name[]): Record<Name, string> {
  const fields = record(parseJson(json), "The text");
  const texts = names.map((name) => {
    const text = fields[name];
    if (typeof text !== "string") throw new Error(`${name} isn't a text.`);
    return [name, text];
  });
  return Object.fromEntries(texts) as Record<Name, string>;
}
