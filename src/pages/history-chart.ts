import type { ReportedState } from "../domain/state.ts";
import type { PageData } from "./data.ts";
import type { Reader } from "./time.ts";

export const RANGES = ["24h", "7d", "30d", "1y"] as const;
export type Range = (typeof RANGES)[number];

export interface HistoryChart {
  ranges: readonly { range: Range; label: string; current: boolean }[];
  buckets: readonly {
    /** Null without a reading. */
    share: number | null;
    state: ReportedState | null;
    time: string;
    value: string;
  }[];
  /** The percentage at the foot of the chart. Its top is always 100. */
  floor: number;
  /** Four labels from the top down, and five from the left. */
  axis: readonly string[];
  ticks: readonly string[];
  /** What the chart shows, for a screen reader. */
  label: string;
}

/** The availability of all providers together. */
export const historyChart: (data: PageData, reader: Reader, range: Range) => HistoryChart = () => ({
  ranges: [],
  buckets: [],
  floor: 0,
  axis: [],
  ticks: [],
  label: "",
});
