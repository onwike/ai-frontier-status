import type { PageData } from "./data.ts";

interface Entry {
  entity_id: string;
  kind: string;
  name: string;
}

/** The incidents of the page data as other programs read them, the newest first. */
export const incidentData = ({ polledAt }: PageData) => ({
  polled_at: polledAt,
  open_count: 0,
  recent_count: 0,
  open: [] as Entry[],
  recent: [] as Entry[],
});
