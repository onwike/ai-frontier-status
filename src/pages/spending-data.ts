/** The name of the entry that holds what the board spends. */
export const SPENDING_KEY = "spending";

/** What the board's AI calls and its share of Cloudflare's fee cost. It's plain JSON, and every time in it is UTC text. */
export interface SpendingData {
  computedAt: string;
  /** The month (UTC) that the amount covers, such as "2026-12". */
  month: string;
  /** Since the month began, to the cent, or null while a bill or the share of the fee isn't current. */
  spentDollars: number | null;
  /** The board's share of the monthly fee, as large as its share of the account's requests over 30 days. */
  feeDollars: number | null;
  /** The part of the whole that no bill names: the share of the fee, and the calls that aren't on a bill yet. */
  estimatedDollars: number;
  /** The tokens of every AI call since midnight UTC. */
  tokensToday: number;
}
