import type { GatherOptions } from "./gather.ts";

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

/** Sends each provider that has a key one request for the hour. */
export const sendRealRequests: (
  db: D1Database,
  secrets: ModelSecrets,
  scheduledAt: Date,
  options: GatherOptions,
) => Promise<void> = () => Promise.resolve();
