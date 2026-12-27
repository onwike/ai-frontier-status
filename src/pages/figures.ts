import type { Measured } from "../domain/availability.ts";
import type { ReportedState } from "../domain/state.ts";
import type { PageData } from "./data.ts";
import type { Reader } from "./time.ts";

/** A stretch of a chart. */
export interface Bucket extends Measured {
  from: Date;
  /** Its end, or now for the one in progress. */
  to: Date;
}

/** How fast a product answered the probes of the last 24 hours, in milliseconds. */
export interface Responses {
  /** The median of each quarter of an hour, or null without a response. */
  quarters: (number | null)[];
  nominal: number;
  highest: number;
  latest: number;
}

type Read<T> = (data: PageData, reference: string, reader: Reader) => T;

export const quartersOf: Read<Bucket[]> = () => [];
export const dayShare: Read<number | null> = () => 0;
export const worstIn: (measured: Measured) => ReportedState | null = () => null;
export const percent: (value: number) => string = () => "";
export const responsesOf: Read<Responses | null> = () => null;
