import type { Catalog } from "../domain/catalog.ts";
import type { ReportedState } from "../domain/state.ts";
import type { COPY } from "./copy.ts";
import type { EngineeringData } from "./engineering-data.ts";
import type { Reader } from "./time.ts";

/** A figure, and the address of the record it comes from. */
export interface Figure {
  text: string;
  source: string;
}

/** A line of text with figures in it. */
export type Line = readonly (string | Figure)[];

/** What the engineering page shows. */
export interface EngineeringPage {
  stages: readonly Stage[];
  rules: readonly { title: string; text: Line }[];
}

/** A step on the way from a source to the page. */
export interface Stage {
  name: string;
  parts: readonly Part[];
}

/** What does the work there, and its last run where it leaves a record of one. */
export interface Part {
  id: PartName;
  name: string;
  note: string;
  text: string;
  run: { state: ReportedState | null; text: string | Figure } | null;
}

type PartName = keyof typeof COPY.engineering.flow.parts;

export const engineeringPage: (
  data: EngineeringData | null,
  catalog: Catalog,
  reader: Reader,
) => EngineeringPage = () => ({ stages: [], rules: [] });
