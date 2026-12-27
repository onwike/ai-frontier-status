import type { Tokens } from "./prices.ts";

/** What a model answered. The tokens are null when the answer holds no plain count of them. */
export interface ModelAnswer {
  text: string;
  tokens: Tokens | null;
}

type Reader = (body: string) => ModelAnswer;

export const readResponse: Reader = () => ({ text: "", tokens: null });
export const readInteraction: Reader = () => ({ text: "", tokens: null });
export const readMessage: Reader = () => ({ text: "", tokens: null });
export const readChat: Reader = () => ({ text: "", tokens: null });
