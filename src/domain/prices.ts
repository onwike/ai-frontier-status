import type { Evidence } from "./catalog.ts";
import { DOLLAR } from "./spending.ts";

/** Dollars for 1,000 neurons of Workers AI past the free ones. */
export const NEURON_PRICE: { dollars: number; source: Evidence } = {
  dollars: 0.011,
  source: {
    url: "https://developers.cloudflare.com/workers-ai/platform/pricing/",
    checked: "2026-12-27",
  },
};

export const costOfNeurons = (neurons: number): number =>
  Math.round((neurons * NEURON_PRICE.dollars * DOLLAR) / 1_000);

/** The tokens that a model read and wrote. */
export interface Tokens {
  in: number;
  out: number;
}

/** Dollars for a million tokens of each model. */
export const TOKEN_PRICES: Readonly<Record<string, Tokens & { source: Evidence }>> = {};

/** What the tokens of a model cost. */
export const costOfTokens: (model: string, tokens: Tokens) => number = () => 0;
