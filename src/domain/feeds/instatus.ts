import { each, parseJson, record, text, translate, type Fields } from "../shape.ts";
import type { ReportedState } from "../state.ts";
import { fullList, type ComponentState, type FeedReader } from "./reading.ts";

const STATES: Readonly<Record<string, ReportedState>> = {
  OPERATIONAL: "Operational",
  UNDERMAINTENANCE: "Degraded",
  DEGRADEDPERFORMANCE: "Degraded",
  PARTIALOUTAGE: "Degraded",
  MAJOROUTAGE: "Down",
};

/** Reads Instatus's `/v3/components.json`, where a group holds its components as children. */
export const readInstatus: FeedReader = (body) =>
  fullList(each(record(parseJson(body), "The feed").components, "components", family).flat());

function family({ id, status, children }: Fields, place: string): ComponentState[] {
  return [
    [text(id, `${place}.id`), translate(status, STATES, `${place}.status`)],
    ...each(children, `${place}.children`, family).flat(),
  ];
}
