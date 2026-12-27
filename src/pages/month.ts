import type { ReportedState } from "../domain/state.ts";
import type { PageData } from "./data.ts";
import type { Reader } from "./time.ts";

/** The last 30 days, each a day in the reader's time zone. */
export interface Month {
  /** The share of the time in which the status page reported normal operation. */
  availability: string;
  /** The worst that was reported on each day, or null for a day without a reading. */
  days: readonly (ReportedState | null)[];
  /** The dates that stand below days with trouble. */
  dates: readonly { day: number; text: string }[];
  /** "Incidents on Nov 30, Dec 9 and Dec 15." */
  text: string;
}

export const monthOf: (data: PageData, reference: string, reader: Reader) => Month = () => ({
  availability: "",
  days: [],
  dates: [],
  text: "",
});
