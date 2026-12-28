import { each, parseJson, record, text, translate } from "../shape.ts";
import { currentEvents, type ComponentState, type FeedReader } from "./reading.ts";
import { COMPONENT_STATES } from "./statuspage.ts";

/** Reads incident.io's `/api/v1/summary`, which lists the components of each current event. */
export const readIncidentIo: FeedReader = (body) => {
  const feed = record(parseJson(body), "The feed");
  return currentEvents(
    ["ongoing_incidents", "in_progress_maintenances"].flatMap((events) =>
      each(feed[events], events, ({ affected_components }, event) =>
        each(
          affected_components,
          `${event}.affected_components`,
          ({ id, current_status }, place): ComponentState => [
            text(id, `${place}.id`),
            translate(current_status, COMPONENT_STATES, `${place}.current_status`),
          ],
        ),
      ).flat(),
    ),
  );
};
