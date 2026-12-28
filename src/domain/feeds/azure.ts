import { currentEvents, type ComponentState, type FeedReader } from "./reading.ts";
import { rssItems, type RssItem } from "./rss.ts";

/** The feed's own name for the services outside any single region. */
const NON_REGIONAL = "Public Non-Regional";

/**
 * Reads the one feed Azure publishes for all its services. The categories of an item name the services
 * and regions, and every event reads as degraded.
 */
export const readAzure: FeedReader = (body) =>
  currentEvents(
    rssItems(body).flatMap((event): ComponentState[] =>
      placesOf(event).map((name) => [name, "Degraded"]),
    ),
  );

/** The services and regions of an event. */
export function placesOf(event: RssItem): string[] {
  const named = event.all("category");
  return named.length > 0 ? named : [NON_REGIONAL];
}
