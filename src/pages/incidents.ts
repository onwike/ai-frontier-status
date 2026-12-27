import type { PageData } from "./data.ts";
import type { Reader } from "./time.ts";
import type { Trouble } from "./trouble.ts";

export interface IncidentEntry {
  worst: Trouble;
  title: string;
  /** Who had it, where a page is about more than one. */
  who: string;
  /** "Dec 15, 1:14 PM to 1:40 PM" */
  when: string;
  /** "26 min", or "Ongoing, 16 min" */
  length: string;
}

export const incidentsOf: (
  data: PageData,
  references: readonly { reference: string; name: string }[],
  reader: Reader,
) => IncidentEntry[] = () => [];

export const lengthOf = (ms: number): string => String(ms);
