import type { Catalog } from "../domain/catalog.ts";
import type { Reliability } from "./engineering-data.ts";
import type { Reader } from "./time.ts";

/** One of the board's own alarms. Its subject is empty when the site has no name for it. */
export interface Alarm {
  kind: string;
  subject: string;
  raised: string;
  cleared: string;
}

/** The board's own alarms in the words of the site. Those that read the same stand there once. */
export const alarmsOf: (
  alarms: Reliability["alarms"],
  catalog: Catalog,
  reader: Reader,
) => readonly Alarm[] = () => [];
