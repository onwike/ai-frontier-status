import { each, parseJson, record, text, translate, type Fields } from "../shape.ts";
import type { ReportedState } from "../state.ts";
import { currentEvents, type ComponentState, type FeedReader } from "./reading.ts";

/** Google's words for an open incident. */
const STATES: Readonly<Record<string, ReportedState>> = {
  AVAILABLE: "Operational",
  SERVICE_INFORMATION: "Degraded",
  SERVICE_DISRUPTION: "Degraded",
  SERVICE_OUTAGE: "Down",
};

/**
 * Reads `incidents.json`, in which an open incident has no `end`. An affected product counts under its
 * own id and under "product/location" for each location in trouble. An incident without a location
 * counts as global, and one that names the global location alone also counts under "product/everywhere".
 */
export const readGoogleCloud: FeedReader = (body) =>
  currentEvents(each(parseJson(body), "incidents", openIncident).flat());

function openIncident(incident: Fields, place: string): ComponentState[] {
  if (incident.end) return [];
  const update = `${place}.most_recent_update`;
  const { status } = record(incident.most_recent_update, update);
  const state = translate(status, STATES, `${update}.status`);
  const products = ids(incident.affected_products, `${place}.affected_products`);
  const named = ids(incident.currently_affected_locations, `${place}.currently_affected_locations`);
  const locations = named.length > 0 ? named : ["global"];
  if (named.length > 0 && named.every((location) => location === "global")) {
    locations.push("everywhere");
  }
  return products
    .flatMap((product) => [product, ...locations.map((location) => `${product}/${location}`)])
    .map((id) => [id, state]);
}

function ids(value: unknown, place: string): string[] {
  return each(value, place, ({ id }, entry) => text(id, `${entry}.id`));
}
