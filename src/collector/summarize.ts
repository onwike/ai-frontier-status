import type { Catalog } from "../domain/catalog.ts";
import { officialStates } from "../domain/official.ts";
import {
  boardPosture,
  inWords,
  providerPosture,
  type Posture,
  type Rated,
} from "../domain/posture.ts";
import { objection } from "../domain/summary-check.ts";
import { lastReadings } from "./store.ts";

const WRITER = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
const GUARD = "@cf/meta/llama-guard-3-8b";

/** Neurons for each token in and out, from Cloudflare's price list of December 27, 2026. */
const NEURONS = {
  [WRITER]: { in: 0.026668, out: 0.204805 },
  [GUARD]: { in: 0.044003, out: 0.00273 },
};

/** The most neurons that summaries may use in a day (UTC). */
export const DAILY_NEURONS = 5_000;

/** Set aside before each summary. No summary with its safety check can use more. */
export const NEURONS_SET_ASIDE = 100;

const REWRITE_AFTER_HOURS = 5;
const RETRY_AFTER_HOURS = 1;
const MAX_TOKENS = 120;
const NO_ANSWER = "no answer";

/** The part of the Workers AI binding that summaries use. */
export interface Models {
  run(
    model: string,
    input: {
      messages: { role: string; content: string }[];
      max_tokens: number;
      temperature: number;
    },
  ): Promise<unknown>;
}

/**
 * Writes the summaries that are due: one for the board and one for each provider. A posture with an
 * Unknown state gets none, and the last summary holds again once every state is back.
 */
export async function summarize(
  db: D1Database,
  ai: Models,
  catalog: Catalog,
  now: Date,
): Promise<void> {
  const last = await lastSummaries(db);
  for (const [subject, posture] of await postures(db, catalog, now)) {
    if (posture.items.some(({ state }) => state === "Unknown")) continue;
    const story = JSON.stringify(posture);
    const before = last.get(subject);
    const hours = before?.objection === NO_ANSWER ? RETRY_AFTER_HOURS : REWRITE_AFTER_HOURS;
    const due = new Date(now.getTime() - hours * 3_600_000).toISOString();
    if (before?.posture === story && before.written_at > due) continue;
    if (!(await setNeuronsAside(db, now))) return;
    const { text, refused, used } = await write(ai, posture);
    await db.batch([
      db
        .prepare("UPDATE neurons SET used = used + ? WHERE day = ?")
        .bind(Math.ceil(used) - NEURONS_SET_ASIDE, now.toISOString().slice(0, 10)),
      db
        .prepare(
          `INSERT INTO summaries (subject, posture, text, objection, written_at)
           VALUES (?, ?, ?, ?, ?)
           ON CONFLICT (subject) DO UPDATE
           SET posture = excluded.posture, text = excluded.text, objection = excluded.objection,
             written_at = excluded.written_at`,
        )
        .bind(subject, story, refused === null ? text : null, refused, now.toISOString()),
    ]);
  }
}

/** The summaries that passed the check. One of an earlier posture doesn't count. */
export async function currentSummaries(
  db: D1Database,
  catalog: Catalog,
  now: Date,
): Promise<Map<string, string>> {
  const last = await lastSummaries(db);
  const current = [...(await postures(db, catalog, now))].flatMap(([subject, posture]) => {
    const { posture: story, text } = last.get(subject) ?? { posture: null, text: null };
    return story === JSON.stringify(posture) && text !== null ? [[subject, text] as const] : [];
  });
  return new Map(current);
}

/** The board's posture under "board", and each provider's under its id. */
async function postures(
  db: D1Database,
  catalog: Catalog,
  now: Date,
): Promise<Map<string, Posture>> {
  const polls = await lastReadings(db);
  const states = officialStates(catalog, polls, now);
  const providers = catalog.providers.map(
    (provider) => [provider.id, providerPosture(catalog, provider, polls, now)] as const,
  );
  return new Map(
    [["board", boardPosture(catalog, states)] as const, ...providers].filter(
      ([, { items }]) => items.length > 0,
    ),
  );
}

interface Summary {
  posture: string;
  text: string | null;
  objection: string | null;
  written_at: string;
}

async function lastSummaries(db: D1Database): Promise<Map<string, Summary>> {
  const { results } = await db
    .prepare("SELECT subject, posture, text, objection, written_at FROM summaries")
    .all<Summary & { subject: string }>();
  return new Map(results.map((summary) => [summary.subject, summary]));
}

async function setNeuronsAside(db: D1Database, now: Date): Promise<boolean> {
  const { meta } = await db
    .prepare(
      `INSERT INTO neurons (day, used) VALUES (?1, ?2)
       ON CONFLICT (day) DO UPDATE SET used = used + ?2 WHERE used + ?2 <= ?3`,
    )
    .bind(now.toISOString().slice(0, 10), NEURONS_SET_ASIDE, DAILY_NEURONS)
    .run();
  return meta.changes === 1;
}

const SAID: Record<Rated, string> = {
  Operational: "reports normal operation",
  Unknown: "status is Unknown",
  Degraded: "reports degraded performance",
  Down: "reports an outage",
};

const RULES = `You write the overview of a status board. Write one or two short, plain sentences.
Use only the states given. Name everything that does not report normal operation.
Give each state as "reports normal operation", "reports degraded performance" or "reports an outage".
For the rest, write "All other providers report normal operation." or the same with "components".
Write numbers up to nine as words. Add no advice, causes, times or opinions.`;

/** Asks for a summary, then checks it against the posture and for safety. */
async function write(
  ai: Models,
  posture: Posture,
): Promise<{ text: string; refused: string | null; used: number }> {
  let used = 0;
  const ask = async (
    model: keyof typeof NEURONS,
    messages: { role: string; content: string }[],
  ) => {
    const answer = (await ai.run(model, { messages, max_tokens: MAX_TOKENS, temperature: 0 })) as {
      response?: unknown;
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    };
    const { prompt_tokens: read, completion_tokens: written } = answer.usage ?? {};
    // Without a count, the whole share that was set aside counts as used.
    used +=
      read === undefined || written === undefined
        ? NEURONS_SET_ASIDE / 2
        : read * NEURONS[model].in + written * NEURONS[model].out;
    return answer.response;
  };
  const lines = [...posture.items, ...posture.platforms].map(
    ({ name, state }) => `${name}: ${SAID[state]}`,
  );
  const count = `There are ${inWords(posture.items.length)} ${posture.kind}s.`;
  const facts = [count, ...lines].join("\n");
  try {
    const answer = await ask(WRITER, [
      { role: "system", content: RULES },
      { role: "user", content: facts },
    ]);
    const text = typeof answer === "string" ? answer.trim() : "";
    const refused = objection(text, posture);
    if (refused !== null) return { text, refused, used };
    const verdict = await ask(GUARD, [
      { role: "user", content: facts },
      { role: "assistant", content: text },
    ]);
    return { text, refused: isSafe(verdict) ? null : "unsafe", used };
  } catch {
    return { text: "", refused: NO_ANSWER, used: NEURONS_SET_ASIDE };
  }
}

/** The guard answers with the word or with an object. */
function isSafe(verdict: unknown): boolean {
  if (typeof verdict === "string") return verdict.trim().toLowerCase() === "safe";
  return (
    typeof verdict === "object" && verdict !== null && "safe" in verdict && verdict.safe === true
  );
}
