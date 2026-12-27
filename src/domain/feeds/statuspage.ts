import { each, parseJson, record, text, translate } from "../shape.ts";
import type { ReportedState } from "../state.ts";
import { fullList, type FeedReader } from "./reading.ts";

/** Statuspage's words for a component. incident.io says `full_outage` for `major_outage`. */
export const COMPONENT_STATES: Readonly<Record<string, ReportedState>> = {
  operational: "Operational",
  under_maintenance: "Degraded",
  degraded_performance: "Degraded",
  partial_outage: "Degraded",
  major_outage: "Down",
  full_outage: "Down",
};

/**
 * Reads `/api/v2/summary.json` or `/api/v2/components.json`, which Statuspage defined and incident.io
 * serves too. Only the components count.
 */
export const readStatuspage: FeedReader = (body) =>
  fullList(
    each(record(parseJson(body), "The feed").components, "components", ({ id, status }, place) => [
      text(id, `${place}.id`),
      translate(status, COMPONENT_STATES, `${place}.status`),
    ]),
  );
