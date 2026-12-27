import { chart } from "../looks/chart/look.ts";
import { document } from "../looks/document.ts";
import type { Look } from "../looks/look.ts";
import { COPY } from "../pages/copy.ts";
import { noData, type PageData } from "../pages/data.ts";
import { frameOf, type Owner, type Version } from "../pages/frame.ts";
import { RANGES } from "../pages/history-chart.ts";
import { liveBoard } from "../pages/live-board.ts";
import { SEED_CATALOG } from "../seed-catalog.ts";
import { readAssets } from "./assets.ts";
import { readData, readLook } from "./content.ts";
import { HEADERS } from "./headers.ts";
import { readerOf } from "./reader.ts";

export interface Env {
  /** Holds what the collector publishes, and the setting that chooses the look. */
  PAGES: KVNamespace;
  ASSETS: Fetcher;
  VERSION?: Version;
  OWNER?: Owner;
}

const LOOKS: Readonly<Record<string, Look>> = { chart };
const DEFAULT_LOOK = "chart";

export default {
  async fetch(request, env) {
    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response(null, { status: 405, headers: { ...HEADERS, Allow: "GET, HEAD" } });
    }
    const { pathname, searchParams } = new URL(request.url);
    if (pathname !== "/") return new Response("Not found", { status: 404, headers: HEADERS });
    const reader = readerOf(request);
    const [data, live, assets] = await Promise.all([
      readData(env.PAGES, reader.now),
      readLook(env.PAGES, LOOKS, DEFAULT_LOOK),
      readAssets(env.ASSETS),
    ]);
    // An open page keeps its look when it brings itself up to date.
    const open = request.headers.get("Page-Style");
    const name = Object.keys(LOOKS).find((one) => assets[one]?.style === open) ?? live;
    const look = LOOKS[name];
    const files = assets[name];
    if (look === undefined || files === undefined) throw new Error(`No look is named ${name}.`);
    const range = RANGES.find((one) => one === searchParams.get("range")) ?? "24h";
    const render = (shown: PageData): Response => {
      const site = { owner: env.OWNER ?? {}, version: env.VERSION };
      const { name: title, lead } = COPY.liveBoard;
      const frame = frameOf(shown, reader, site, {
        path: pathname,
        name: title,
        description: lead,
      });
      const page = look.frame(frame, look.liveBoard(liveBoard(shown, reader, range)));
      return new Response(document(frame, files, page), { headers: HEADERS });
    };
    try {
      return render(data);
    } catch (error) {
      // The collector is deployed on its own, so for a moment its data can have another form.
      console.error("The page data can't be shown.", error);
      return render(noData(SEED_CATALOG, reader.now));
    }
  },
} satisfies ExportedHandler<Env>;
