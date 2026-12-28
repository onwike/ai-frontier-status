/** The name of the entry that holds what the board's AI calls cost. */
export const SPENDING_KEY = "spending";

/** What the board's AI calls cost. It's plain JSON, and every time in it is UTC text. */
export interface SpendingData {
  computedAt: string;
  /** The month (UTC) that the amount covers, such as "2026-12". */
  month: string;
  /** Since the month began, to the cent, or null while a bill isn't current. */
  spentDollars: number | null;
  /** The board's share of the monthly fee. */
  feeDollars: number | null;
  /** The part of it that no bill names yet, worked out from the tokens of the calls. */
  estimatedDollars: number;
  /** The tokens of every AI call since midnight UTC. */
  tokensToday: number;
}
