import type { Assets } from "../looks/document.ts";

/** The list that the build writes. It belongs to this version, so it's read only once. */
let list: Record<string, Assets> | undefined;

export async function readAssets(files: Fetcher): Promise<Record<string, Assets>> {
  if (list !== undefined) return list;
  const response = await files.fetch("https://assets.local/assets.json");
  list = await response.json<Record<string, Assets>>();
  return list;
}
