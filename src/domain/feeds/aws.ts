import { ShapeError, translate } from "../shape.ts";
import type { ReportedState } from "../state.ts";
import { currentEvents, type FeedReader } from "./reading.ts";
import { rssItems } from "./rss.ts";

/** The words before the colon in a title. */
const STATES: Readonly<Record<string, ReportedState>> = {
  "Service is operating normally": "Operational",
  "Informational message": "Degraded",
  "Service impact": "Degraded",
  "Service degradation": "Degraded",
  "Service disruption": "Down",
};

/**
 * Reads a feed of AWS Health, which holds one item for each update of an event. The item's guid ends in
 * the service, the region and the time, and the newest item for each service and region decides.
 */
export const readAws: FeedReader = (body) => {
  const newest = new Map<string, { time: number; state: ReportedState }>();
  for (const [index, item] of rssItems(body).entries()) {
    const place = `item[${String(index)}]`;
    const [, id, time] = /#([a-z\d-]+)_(\d+)$/.exec(item.one("guid")) ?? [];
    if (id === undefined) throw new ShapeError(`${place}.guid names no service.`);
    if (Number(time) <= (newest.get(id)?.time ?? 0)) continue;
    const title = item.one("title");
    const state = translate(title.split(":")[0], STATES, `${place}.title`);
    newest.set(id, {
      time: Number(time),
      state: title.includes("[RESOLVED]") ? "Operational" : state,
    });
  }
  return currentEvents([...newest].map(([id, { state }]) => [id, state]));
};
