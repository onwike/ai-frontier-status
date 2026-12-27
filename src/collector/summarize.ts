import type { Catalog } from "../domain/catalog.ts";

export const DAILY_NEURONS = 5_000;
export const NEURONS_SET_ASIDE = 100;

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

export const summarize: (
  db: D1Database,
  ai: Models,
  catalog: Catalog,
  now: Date,
) => Promise<void> = () => Promise.resolve();

export const currentSummaries: (
  db: D1Database,
  catalog: Catalog,
  now: Date,
) => Promise<Map<string, string>> = () => Promise.resolve(new Map<string, string>());
