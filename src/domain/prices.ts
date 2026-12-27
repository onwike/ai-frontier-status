import type { Evidence } from "./catalog.ts";
import { DOLLAR } from "./spending.ts";

/** A price list, and the day it was last read. */
const priceList = (url: string): Evidence => ({ url, checked: "2026-12-27" });

/** Dollars for 1,000 neurons of Workers AI past the free ones. */
export const NEURON_PRICE: { dollars: number; source: Evidence } = {
  dollars: 0.011,
  source: priceList("https://developers.cloudflare.com/workers-ai/platform/pricing/"),
};

export const costOfNeurons = (neurons: number): number =>
  Math.round((neurons * NEURON_PRICE.dollars * DOLLAR) / 1_000);

/** The tokens that a model read and wrote. */
export interface Tokens {
  in: number;
  out: number;
}

interface Price extends Tokens {
  source: Evidence;
  /** Dollars for a request that breaks the provider's rules, where it charges for one. */
  fee?: number;
}

/** Dollars for a million tokens of each model, at the hours when it costs the most. */
export const TOKEN_PRICES: Readonly<Record<string, Price>> = {
  "gpt-6-luna": {
    in: 0.1,
    out: 0.5,
    source: priceList("https://developers.openai.com/api/docs/pricing"),
  },
  "claude-haiku-5-5": {
    in: 0.1,
    out: 0.5,
    source: priceList("https://platform.claude.com/docs/en/about-claude/pricing"),
  },
  "gemini-3.5-flash-lite": {
    in: 0.3,
    out: 2.5,
    source: priceList("https://aistudio.google.com/docs/pricing"),
  },
  "grok-4.3": {
    in: 1.25,
    out: 2.5,
    fee: 0.05,
    source: priceList("https://docs.grok.com/developers/pricing"),
  },
  "deepseek-flash": {
    in: 0.3,
    out: 1.2,
    source: priceList("https://api-docs.deepseek.com/quick_start/pricing"),
  },
  "command-r7b-12-2024": {
    in: 0.0375,
    out: 0.15,
    source: priceList("https://cohere.com/pricing"),
  },
  "perplexity/hydra-1-flash": {
    in: 0.15,
    out: 0.5,
    source: priceList("https://docs.perplexity.ai/docs/agent-api/models"),
  },
  "muse-ember-1.1": {
    in: 0.07,
    out: 0.35,
    source: priceList("https://dev.meta.ai/docs/pricing-rate-limits"),
  },
};

/** What the tokens of a model cost, or Infinity for a model without a price. */
export function costOfTokens(model: string, tokens: Tokens): number {
  const price = TOKEN_PRICES[model];
  if (price === undefined) return Infinity;
  return Math.round((tokens.in * price.in + tokens.out * price.out) * (DOLLAR / 1_000_000));
}

/** The most that a request can cost which takes no more than the given tokens. */
export const highestCost = (model: string, most: Tokens): number =>
  Math.max(costOfTokens(model, most), (TOKEN_PRICES[model]?.fee ?? 0) * DOLLAR);
