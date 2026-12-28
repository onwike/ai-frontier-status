import type { Catalog } from "../domain/catalog.ts";
import type { PageData } from "./data.ts";

interface Entity {
  kind: "provider" | "product" | "platform";
  name: string;
}

/** The incidents of the page data, or of one entity, as other programs read them, the newest first. */
export function incidentData({ catalog, polledAt, incidents }: PageData, only?: string) {
  const entities = entitiesOf(catalog);
  const entries = incidents.flatMap(({ reference, openedAt, closedAt, worst, told }) => {
    const entity = entities.get(reference);
    if (entity === undefined) return [];
    const entity_id = `${entity.kind}:${reference}`;
    if (only !== undefined && entity_id !== only) return [];
    return [
      {
        entity_id,
        ...entity,
        title: told?.title || null,
        peak_status: worst.toLowerCase(),
        started_at: openedAt,
        ended_at: closedAt,
        duration_ms: closedAt === null ? null : Date.parse(closedAt) - Date.parse(openedAt),
      },
    ];
  });
  const open = entries.filter((entry) => entry.ended_at === null);
  const recent = entries.filter((entry) => entry.ended_at !== null);
  return {
    polled_at: polledAt,
    open_count: open.length,
    recent_count: recent.length,
    open,
    recent,
  };
}

/** What each reference of the catalog stands for. */
function entitiesOf({ providers, platforms }: Catalog): Map<string, Entity> {
  const entities = new Map<string, Entity>();
  for (const { id, name, products } of providers) {
    entities.set(id, { kind: "provider", name });
    for (const product of products) {
      entities.set(`${id}/${product.id}`, { kind: "product", name: `${name} / ${product.name}` });
    }
  }
  for (const { id, name, parts } of platforms) {
    entities.set(id, { kind: "platform", name });
    for (const part of parts) {
      entities.set(`${id}/${part.id}`, { kind: "platform", name: `${name} / ${part.name}` });
    }
  }
  return entities;
}
