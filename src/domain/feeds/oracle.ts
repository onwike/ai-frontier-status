import { each, parseJson, record, text, translate } from "../shape.ts";
import type { ReportedState } from "../state.ts";
import { fullList, type ComponentState, type FeedReader } from "./reading.ts";

/** Oracle's words for a service. */
const STATES: Readonly<Record<string, ReportedState>> = {
  NormalPerformance: "Operational",
  Informational: "Operational",
  ServiceDisruption: "Degraded",
  ServiceDown: "Down",
};

/** Reads `/api/v2/components.json`, which lists each service in each region. The id is "region/service". */
export const readOracle: FeedReader = (body) =>
  fullList(
    each(
      record(parseJson(body), "The feed").regionHealthReports,
      "regionHealthReports",
      ({ regionId, serviceHealthReports }, region) =>
        each(
          serviceHealthReports,
          `${region}.serviceHealthReports`,
          ({ serviceId, serviceStatus }, place): ComponentState => [
            `${text(regionId, `${region}.regionId`)}/${text(serviceId, `${place}.serviceId`)}`,
            translate(serviceStatus, STATES, `${place}.serviceStatus`),
          ],
        ),
    ).flat(),
  );
