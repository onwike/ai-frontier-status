import { ShapeError, translate } from "../shape.ts";
import type { ReportedState } from "../state.ts";
import { currentEvents, type ComponentState, type FeedReader } from "./reading.ts";
import { rssItems, type RssItem } from "./rss.ts";

const SEVERITIES: Readonly<Record<string, ReportedState>> = {
  info: "Degraded",
  disruption: "Degraded",
  outage: "Down",
};

/**
 * Reads the feed of SpaceXSI's status page, which holds an item for each incident and component. The
 * link names the component, and the two categories are the severity and the phase.
 */
export const readSpaceXsi: FeedReader = (body) =>
  currentEvents(
    rssItems(body).flatMap((item, index): ComponentState[] => {
      const place = `item[${String(index)}]`;
      if (isOver(item, place)) return [];
      const [severity] = item.all("category");
      return [[componentOf(item, place), translate(severity, SEVERITIES, `${place}.category[0]`)]];
    }),
  );

export const isOver = (item: RssItem, place: string): boolean =>
  translate(item.all("category")[1], { active: false, resolved: true }, `${place}.category[1]`);

/** The component that the link of an item names. */
export function componentOf(item: RssItem, place: string): string {
  const component = /^https:\/\/[^/]+\/([^/]+)\/[^/]+$/.exec(item.one("link"))?.[1];
  if (component === undefined) throw new ShapeError(`${place}.link names no component.`);
  return component;
}
