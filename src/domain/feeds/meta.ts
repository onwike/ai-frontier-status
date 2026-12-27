import { each, parseJson, record, ShapeError, translate } from "../shape.ts";
import type { ReportedState } from "../state.ts";
import { fullList, type ComponentState, type FeedReader } from "./reading.ts";

/** Meta's words for a state. Its own status page counts "resolved" as working. */
const STATES: Readonly<Record<string, ReportedState>> = {
  operational: "Operational",
  resolved: "Operational",
  degraded: "Degraded",
  outage: "Down",
};

/**
 * Reads the Meta Model API's `/v1/status`. It rates the API as a whole, under "service_status", and
 * lists models, which count together under "model_statuses". The list is empty while none has trouble.
 */
export const readMeta: FeedReader = (body) => {
  const { is_alive, service_status, model_statuses } = record(parseJson(body), "The feed");
  if (typeof is_alive !== "boolean") throw new ShapeError("is_alive isn't true or false.");
  const state = translate(service_status, STATES, "service_status");
  const models = each(
    model_statuses ?? [],
    "model_statuses",
    ({ status }, place): ComponentState => [
      "model_statuses",
      translate(status, STATES, `${place}.status`),
    ],
  );
  return fullList([
    ["service_status", is_alive ? state : "Down"],
    ["model_statuses", "Operational"],
    ...models,
  ]);
};
