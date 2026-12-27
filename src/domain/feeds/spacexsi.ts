import { ShapeError, translate } from "../shape.ts";
import type { ReportedState } from "../state.ts";
import { currentEvents, type ComponentState, type FeedReader } from "./reading.ts";
import { rssItems } from "./rss.ts";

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
      const [severity, phase] = item.all("category");
      if (!translate(phase, { active: true, resolved: false }, `${place}.category[1]`)) return [];
      const component = /^https:\/\/[^/]+\/([^/]+)\/[^/]+$/.exec(item.one("link"))?.[1];
      if (component === undefined) throw new ShapeError(`${place}.link names no component.`);
      return [[component, translate(severity, SEVERITIES, `${place}.category[0]`)]];
    }),
  );
