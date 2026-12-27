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
