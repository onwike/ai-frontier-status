import type { Assets } from "../looks/document.ts";
import type { BuildReport } from "../pages/engineering-data.ts";

/** The list that the build writes. It belongs to this version, so it's read only once. */
let list: Record<string, Assets> | undefined;

export async function readAssets(files: Fetcher): Promise<Record<string, Assets>> {
  if (list !== undefined) return list;
  const response = await files.fetch("https://assets.local/assets.json");
  list = await response.json<Record<string, Assets>>();
  return list;
}

/** What CI found out about this version, or null when the site was built without a report. */
export async function readBuild(files: Fetcher): Promise<BuildReport | null> {
  try {
    const response = await files.fetch("https://assets.local/build.json");
    return response.ok ? await response.json<BuildReport>() : null;
  } catch (error) {
    console.error("The report of the build can't be read.", error);
    return null;
  }
}
