import { readAws } from "./aws.ts";
import { readAzure } from "./azure.ts";
import { readGoogleCloud } from "./google-cloud.ts";
import { readInstatus } from "./instatus.ts";
import { readMeta } from "./meta.ts";
import { readOracle } from "./oracle.ts";
import type { FeedReader } from "./reading.ts";
import { readSpaceXsi } from "./spacexsi.ts";
import { readStatuspage } from "./statuspage.ts";
import { readFlashduty, readIncidentIo } from "./widget.ts";

/** A reader for each feed format. */
export const FEED_READERS = {
  aws: readAws,
  azure: readAzure,
  flashduty: readFlashduty,
  "google-cloud": readGoogleCloud,
  "incident-io": readIncidentIo,
  instatus: readInstatus,
  meta: readMeta,
  oracle: readOracle,
  spacexsi: readSpaceXsi,
  statuspage: readStatuspage,
} satisfies Record<string, FeedReader>;

export type FeedFormat = keyof typeof FEED_READERS;
