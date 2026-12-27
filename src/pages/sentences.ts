import type { Named } from "../domain/posture.ts";

/** A provider as the sentences speak of it. */
export interface Subject extends Named {
  /** The age of its latest reading. */
  ageMinutes: number | null;
}

/** A platform in trouble, and how many providers in trouble depend on what is wrong there. */
export interface Spread {
  platform: string;
  state: "Degraded" | "Down";
  reached: number;
}

/** A headline in two parts. The second one names the status, and the pages mark it. */
export interface Headline {
  lead: string;
  marked: string;
}

export const headline: (providers: readonly Subject[], spread: Spread | null) => Headline = () => ({
  lead: "",
  marked: "",
});
export const overview: (providers: readonly Subject[]) => string = () => "";
export const providerStatus: (
  provider: Omit<Subject, "name">,
  components: readonly Named[],
) => string = () => "";
export const riskLine: (products: readonly string[], causes: readonly Named[]) => string = () => "";
export const runsOn: (
  platforms: readonly { name: string; purpose: string | null }[],
) => string = () => "";
