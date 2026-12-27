import type { Catalog } from "../domain/catalog.ts";
import {
  inWords,
  MOST_NAMES,
  postures,
  type Named,
  type Posture,
  type Rated,
} from "../domain/posture.ts";
import { costOfNeurons } from "../domain/prices.ts";
import { objection } from "../domain/summary-check.ts";
import { capitalized, listed, namesOf, plural } from "../pages/sentences.ts";
import { settingsIn } from "./settings.ts";
import { setAside, settle } from "./spending.ts";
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
 * Writes the summaries that are due, for the board and for each provider. The pages say a single fact
 * themselves, so a summary takes two. A posture with an Unknown state gets none, and the last summary
 * holds again once every state is back.
 */
export async function summarize(
  db: D1Database,
  ai: Models,
  catalog: Catalog,
  now: Date,
): Promise<void> {
  const { summaries: on = true } = await settingsIn(db);
  const activity = {
    on: on === true,
    capped: true,
    highestCost: costOfNeurons(NEURONS_SET_ASIDE),
  };
  const last = await lastSummaries(db);
  for (const [subject, posture] of postures(catalog, await lastReadings(db), now)) {
    if (posture.items.some(({ state }) => state === "Unknown")) continue;
    if (factsOf(posture).length < 2) continue;
    const story = JSON.stringify(posture);
    const before = last.get(subject);
    const hours = before?.objection === NO_ANSWER ? RETRY_AFTER_HOURS : REWRITE_AFTER_HOURS;
    const due = new Date(now.getTime() - hours * 3_600_000).toISOString();
    if (before?.posture === story && before.written_at > due) continue;
    const money = await setAside(db, "workers-ai", activity, now);
    if (money === null) return;
    if (!(await setNeuronsAside(db, now))) {
      await settle(db, money, { nanos: 0, tokens: 0 }).run();
      return;
    }
    const { text, refused, used, tokens } = await write(ai, posture);
    const neurons = Math.ceil(used);
    await db.batch([
      settle(db, money, { nanos: costOfNeurons(neurons), tokens }),
      db
        .prepare("UPDATE neurons SET used = used + ? WHERE day = ?")
        .bind(neurons - NEURONS_SET_ASIDE, now.toISOString().slice(0, 10)),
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

const SAYS = {
  Down: ["reports an outage", "report an outage"],
  Degraded: ["reports degraded performance", "report degraded performance"],
} as const;

/** What a summary has to say: one fact for each state in trouble, and one for the others. */
export function factsOf({ kind, items, platforms }: Posture): string[] {
  const inState = (list: readonly Named[], state: Rated) =>
    list.filter((item) => item.state === state);
  const trouble = (["Down", "Degraded"] as const).flatMap((state) => {
    const mine = inState(items, state);
    const names = namesOf([...mine, ...inState(platforms, state)]);
    if (names.length === 0) return [];
    const subject =
      kind === "component" && mine.length > MOST_NAMES
        ? `${capitalized(inWords(mine.length))} of ${inWords(items.length)} components`
        : listed(names);
    return [`${subject} ${plural(names.length, SAYS[state])}.`];
  });
  const normal = inState(items, "Operational").length;
  if (normal === 0 || normal === items.length) return trouble;
  const others =
    normal === 1
      ? `The other ${kind} reports normal operation.`
      : `All other ${kind}s report normal operation.`;
  return [...trouble, others];
}

const RULES = `You write the overview of a status board from two or three facts, in one or two short, plain sentences.
Join the facts about trouble into the first sentence with "and" or "while". The fact about the others comes last.
Keep every name, number and state exactly as the facts give them, and say each of them once.
Add nothing: no introduction, advice, causes, times or opinions.`;

/** Asks for a summary, then checks it against the posture and for safety. */
async function write(
  ai: Models,
  posture: Posture,
): Promise<{ text: string; refused: string | null; used: number; tokens: number }> {
  let used = 0;
  let tokens = 0;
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
    tokens += (read ?? 0) + (written ?? 0);
    return answer.response;
  };
  const facts = factsOf(posture).join("\n");
  try {
    const answer = await ask(WRITER, [
      { role: "system", content: RULES },
      { role: "user", content: facts },
    ]);
    const text = typeof answer === "string" ? answer.trim() : "";
    const refused = objection(text, posture);
    if (refused !== null) return { text, refused, used, tokens };
    const verdict = await ask(GUARD, [
      { role: "user", content: facts },
      { role: "assistant", content: text },
    ]);
    return { text, refused: isSafe(verdict) ? null : "unsafe", used, tokens };
  } catch {
    return { text: "", refused: NO_ANSWER, used: NEURONS_SET_ASIDE, tokens };
  }
}

/** The guard answers with the word or with an object. */
function isSafe(verdict: unknown): boolean {
  if (typeof verdict === "string") return verdict.trim().toLowerCase() === "safe";
  return (
    typeof verdict === "object" && verdict !== null && "safe" in verdict && verdict.safe === true
  );
}
