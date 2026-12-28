import { ShapeError, translate } from "../shape.ts";
import type { ReportedState } from "../state.ts";
import { currentEvents, type FeedReader } from "./reading.ts";
import { rssItems, type RssItem } from "./rss.ts";

/** All that the title of an end holds when it doesn't say which event is over. */
export const NORMAL = "Service is operating normally";

/** The words before the colon in a title. */
const STATES: Readonly<Record<string, ReportedState>> = {
  [NORMAL]: "Operational",
  "Informational message": "Degraded",
  "Service impact": "Degraded",
  "Service degradation": "Degraded",
  "Service disruption": "Down",
};

/** What the title of an event's last update holds. */
export const RESOLVED = "[RESOLVED]";

/** Whether an event is over with an update of this title. */
export const isEnd = (title: string): boolean =>
  title.includes(RESOLVED) || title.split(":")[0] === NORMAL;

/**
 * Reads a feed of AWS Health, which holds one item for each update of an event. The item's guid ends in
 * the service, the region and the time, and the newest item for each service and region decides.
 */
export const readAws: FeedReader = (body) => {
  const newest = new Map<string, { time: number; state: ReportedState }>();
  for (const [index, item] of rssItems(body).entries()) {
    const place = `item[${String(index)}]`;
    const { id, time } = serviceOf(item, place);
    if (time <= (newest.get(id)?.time ?? 0)) continue;
    const title = item.one("title");
    const state = translate(title.split(":")[0], STATES, `${place}.title`);
    newest.set(id, { time, state: isEnd(title) ? "Operational" : state });
  }
  return currentEvents([...newest].map(([id, { state }]) => [id, state]));
};

/** The service with its region, and the time in milliseconds. */
export function serviceOf(item: RssItem, place: string): { id: string; time: number } {
  const [, id, seconds] = /#([a-z\d-]+)_(\d+)$/.exec(item.one("guid")) ?? [];
  if (id === undefined) throw new ShapeError(`${place}.guid names no service.`);
  return { id, time: Number(seconds) * 1000 };
}
