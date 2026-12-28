import { each, parseJson, record, text, translate, type Fields } from "../shape.ts";
import type { ReportedState } from "../state.ts";
import { fullList, type ComponentState, type FeedReader } from "./reading.ts";

const STATES: Readonly<Record<string, ReportedState>> = {
  operational: "Operational",
  degraded: "Degraded",
  maintenance: "Degraded",
  under_maintenance: "Degraded",
  partial_outage: "Degraded",
  full_outage: "Down",
};

/** Whether an incident or maintenance in this phase is under way. */
const UNDER_WAY: Readonly<Record<string, boolean>> = {
  investigating: true,
  identified: true,
  monitoring: true,
  resolved: false,
  scheduled: false,
  ongoing: true,
  in_progress: true,
  completed: false,
};

/**
 * Reads Flashduty's `/api/status-page/{id}/summary/active`, which lists the page's components without
 * a state, and the incidents and maintenance that change it.
 */
export const readFlashduty: FeedReader = (body) => {
  const data = record(record(parseJson(body), "The feed").data, "data");
  const { components } = record(data.page, "data.page");
  const listed = each(components, "components", ({ component_id }, place): ComponentState => [
    text(component_id, `${place}.component_id`),
    "Operational",
  ]);
  const ids = new Set(listed.map(([id]) => id));
  const changed = each(data.active_changes, "active_changes", affected).flat();
  return fullList([...listed, ...changed.filter(([id]) => ids.has(id))]);
};

/** The components that a change affects. Flashduty leaves the list out when there are none. */
function affected({ status, affected_components = [] }: Fields, place: string): ComponentState[] {
  if (!translate(status, UNDER_WAY, `${place}.status`)) return [];
  return each(affected_components, `${place}.affected_components`, (component, at) => [
    text(component.component_id, `${at}.component_id`),
    translate(component.status, STATES, `${at}.status`),
  ]);
}
