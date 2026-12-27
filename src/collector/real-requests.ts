import {
  readChat,
  readInteraction,
  readMessage,
  readResponse,
  type ModelAnswer,
} from "../domain/model-answers.ts";
import { costOfTokens, highestCost } from "../domain/prices.ts";
import { ask, AT_ONCE, bearer, inTurn, type GatherOptions } from "./gather.ts";
import { setAside, settle, type PaidCall } from "./spending.ts";

type Secret =
  | "OPENAI_API_KEY"
  | "ANTHROPIC_API_KEY"
  | "GEMINI_API_KEY"
  | "XAI_API_KEY"
  | "DEEPSEEK_API_KEY"
  | "COHERE_API_KEY"
  | "PERPLEXITY_API_KEY"
  | "META_API_KEY";

/** The keys that open the models. */
export type ModelSecrets = Partial<Record<Secret, string>>;

interface Target {
  secret: Secret;
  model: string;
  url: string;
  headers: (key: string) => Record<string, string>;
  /** What the request says besides the model. */
  body: object;
  read: (body: string) => ModelAnswer;
}

const HOUR_MS = 3_600_000;
const TIMEOUT_MS = 30_000;
const PROMPT = "Reply with the word hello.";
/** The most that one request takes, with the few hundred tokens that some providers add to a prompt. */
const MOST_TOKENS = { in: 1_000, out: 256 };

/** The Responses API, which five providers share. */
const responses = (url: string, effort: "none" | "minimal" = "none") => ({
  url,
  headers: bearer,
  body: {
    input: PROMPT,
    reasoning: { effort },
    max_output_tokens: MOST_TOKENS.out,
    store: false,
  },
  read: readResponse,
});

/** One of the cheapest current models of each provider, and how its API takes a request. */
const TARGETS: Readonly<Record<string, Target>> = {
  openai: {
    secret: "OPENAI_API_KEY",
    model: "gpt-6-luna",
    ...responses("https://api.openai.com/v1/responses"),
  },
  anthropic: {
    secret: "ANTHROPIC_API_KEY",
    model: "claude-haiku-5-5",
    url: "https://api.anthropic.com/v1/messages",
    headers: (key) => ({ "x-api-key": key, "anthropic-version": "2026-10-21" }),
    body: {
      messages: [{ role: "user", content: PROMPT }],
      thinking: { type: "disabled" },
      max_tokens: MOST_TOKENS.out,
    },
    read: readMessage,
  },
  google: {
    secret: "GEMINI_API_KEY",
    model: "gemini-3.5-flash-lite",
    url: "https://generativelanguage.googleapis.com/v1/interactions",
    headers: (key) => ({ "x-goog-api-key": key }),
    body: {
      input: PROMPT,
      generation_config: { thinking_level: "minimal", max_output_tokens: MOST_TOKENS.out },
      store: false,
    },
    read: readInteraction,
  },
  spacexsi: {
    secret: "XAI_API_KEY",
    model: "grok-4.3",
    ...responses("https://api.grok.com/v1/responses"),
  },
  deepseek: {
    secret: "DEEPSEEK_API_KEY",
    model: "deepseek-flash",
    ...responses("https://api.deepseek.com/responses"),
  },
  cohere: {
    secret: "COHERE_API_KEY",
    model: "command-r7b-12-2024",
    url: "https://api.cohere.com/v2/chat",
    headers: bearer,
    body: { messages: [{ role: "user", content: PROMPT }], max_tokens: MOST_TOKENS.out },
    read: readChat,
  },
  perplexity: {
    secret: "PERPLEXITY_API_KEY",
    model: "perplexity/hydra-1-flash",
    ...responses("https://api.perplexity.ai/v1/agent"),
  },
  meta: {
    secret: "META_API_KEY",
    model: "muse-ember-1.1",
    ...responses("https://api.meta.ai/v1/responses", "minimal"),
  },
};

/** Sends each provider that has a key one request for the hour, as long as its cost may be spent. */
export async function sendRealRequests(
  db: D1Database,
  secrets: ModelSecrets,
  scheduledAt: Date,
  options: GatherOptions,
): Promise<void> {
  const hour = new Date(Math.floor(scheduledAt.getTime() / HOUR_MS) * HOUR_MS).toISOString();
  await inTurn(Object.entries(TARGETS), AT_ONCE, async ([provider, target]) => {
    const key = secrets[target.secret];
    if (!key) return;
    const { model } = target;
    const now = options.now();
    const call: PaidCall = {
      setting: "real-requests",
      capped: false,
      highestCost: highestCost(model, MOST_TOKENS),
    };
    const money = await setAside(db, provider, call, now);
    if (money === null) return;
    if (!(await takeHour(db, provider, hour, model, now))) {
      await settle(db, money, { nanos: 0, tokens: 0 }).run();
      return;
    }
    const { answered, ms, tokens, nanos, problem } = await send(target, key, options);
    const cost = { nanos: nanos ?? money.nanos, tokens: tokens ?? 0 };
    await db.batch([
      settle(db, money, cost),
      db
        .prepare(
          `UPDATE real_requests SET answered = ?, answered_ms = ?, tokens = ?, nanos = ?, problem = ?
           WHERE provider = ? AND hour = ?`,
        )
        .bind(
          answered === null ? null : Number(answered),
          ms,
          tokens,
          cost.nanos,
          problem,
          provider,
          hour,
        ),
    ]);
  });
}

/** Notes the request before it goes out. False when the provider already has one for the hour. */
async function takeHour(
  db: D1Database,
  provider: string,
  hour: string,
  model: string,
  now: Date,
): Promise<boolean> {
  const { meta } = await db
    .prepare(
      `INSERT INTO real_requests (provider, hour, model, sent_at) VALUES (?, ?, ?, ?)
       ON CONFLICT DO NOTHING`,
    )
    .bind(provider, hour, model, now.toISOString())
    .run();
  return meta.changes === 1;
}

interface Result {
  /** Whether the model answers, or null when nobody can tell. */
  answered: boolean | null;
  ms: number | null;
  tokens: number | null;
  /** What the request cost, or null when nobody can tell. Then all that was set aside for it counts. */
  nanos: number | null;
  problem: string | null;
}

async function send(
  { url, model, headers, body, read }: Target,
  key: string,
  options: GatherOptions,
): Promise<Result> {
  const start = options.now().getTime();
  const answer = await ask(
    url,
    read,
    { timeoutMs: TIMEOUT_MS, ...options },
    {
      method: "POST",
      headers: { ...headers(key), "content-type": "application/json" },
      body: JSON.stringify({ model, ...body }),
    },
  );
  if (answer.outcome !== "read") {
    // A request that the provider turns down says nothing on its model.
    const turnedDown = answer.outcome === "refused" && answer.status < 500;
    return {
      answered: turnedDown || answer.outcome === "malformed" ? null : false,
      ms: null,
      tokens: null,
      nanos: null,
      problem: `${answer.outcome}: ${answer.detail}`,
    };
  }
  const { text, tokens, nanos } = answer.reading;
  const hasText = text.trim() !== "";
  return {
    // A model can reach the most tokens that it may write before it comes to its text.
    answered: hasText || (tokens?.out === 0 ? false : null),
    ms: answer.at.getTime() - start,
    tokens: tokens && tokens.in + tokens.out,
    nanos: nanos ?? (tokens && costOfTokens(model, tokens)),
    problem: hasText ? null : "no text",
  };
}
