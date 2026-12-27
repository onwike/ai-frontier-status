import { each, parseJson, record, text, translate } from "../shape.ts";
import type { ReportedState } from "../state.ts";
import { currentEvents, type ComponentState, type FeedReader } from "./reading.ts";
import { COMPONENT_STATES } from "./statuspage.ts";

/** Reads incident.io's `/api/v1/summary`. */
export const readIncidentIo = widgetReader("current_status", COMPONENT_STATES);

/** Reads Flashduty's `/api/widget/v1/summary.json`. */
export const readFlashduty = widgetReader("status", {
  operational: "Operational",
  maintenance: "Degraded",
  degraded: "Degraded",
  partial_outage: "Degraded",
  full_outage: "Down",
});

/** Both platforms publish this feed for status widgets. It lists the components of each current event. */
function widgetReader(
  statusField: string,
  states: Readonly<Record<string, ReportedState>>,
): FeedReader {
  return (body) => {
    const feed = record(parseJson(body), "The feed");
    return currentEvents(
      ["ongoing_incidents", "in_progress_maintenances"].flatMap((events) =>
        each(feed[events], events, ({ affected_components }, event) =>
          each(
            affected_components,
            `${event}.affected_components`,
            (component, place): ComponentState => [
              text(component.id, `${place}.id`),
              translate(component[statusField], states, `${place}.${statusField}`),
            ],
          ),
        ).flat(),
      ),
    );
  };
}
