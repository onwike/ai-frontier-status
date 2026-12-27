import { DEFAULTS } from "../domain/settings.ts";
import { document } from "../looks/document.ts";
import { LOOKS } from "../looks/looks.ts";
import { noData, type PageData } from "../pages/data.ts";
import type { EngineeringData } from "../pages/engineering-data.ts";
import { frameOf, type Owner, type Version } from "../pages/frame.ts";
import { currentPath } from "../pages/moved.ts";
import { SEED_CATALOG } from "../seed-catalog.ts";
import { readAssets } from "./assets.ts";
import { readData, readEngineering, readLook, readRecord } from "./content.ts";
import { fileAt } from "./files.ts";
import { FILE_HEADERS, HEADERS } from "./headers.ts";
import { pageAt } from "./pages.ts";
import { readerOf } from "./reader.ts";

export interface Env {
  /** Holds what the collector publishes, and the setting that chooses the look. */
  PAGES: KVNamespace;
  ASSETS: Fetcher;
  /** The site's own address, whichever one a request came to. */
  ORIGIN: string;
  /** What search engines may do with the pages. */
  ROBOTS: string;
  VERSION?: Version;
  OWNER?: Owner;
}

export default {
  async fetch(request, env) {
    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response(null, { status: 405, headers: { ...HEADERS, Allow: "GET, HEAD" } });
    }
    const url = new URL(request.url);
    const path = currentPath(url.pathname);
    if (path !== url.pathname) {
      url.pathname = path;
      return new Response(null, { status: 308, headers: { ...HEADERS, Location: url.href } });
    }
    const reader = readerOf(request);
    const record = await readRecord(env.PAGES, url.pathname);
    if (record !== undefined) {
      const headers = { ...FILE_HEADERS, "Content-Type": "application/json" };
      return new Response(JSON.stringify(record, null, 2), { headers });
    }
    const [data, records, live, assets] = await Promise.all([
      readData(env.PAGES, reader.now),
      url.pathname === "/engineering" ? readEngineering(env.PAGES) : null,
      readLook(env.PAGES, LOOKS, DEFAULTS.look),
      readAssets(env.ASSETS),
    ]);
    // An open page keeps its look when it brings itself up to date.
    const open = request.headers.get("Page-Style");
    const name = Object.keys(LOOKS).find((one) => assets[one]?.style === open) ?? live;
    const look = LOOKS[name];
    const files = assets[name];
    if (look === undefined || files === undefined) throw new Error(`No look is named ${name}.`);
    const render = (shown: PageData, recorded: EngineeringData | null): Response => {
      const from = { data: shown, origin: env.ORIGIN, now: reader.now };
      const file = fileAt(url.pathname, from);
      if (file !== null) return file;
      const site = { owner: env.OWNER ?? {}, version: env.VERSION };
      const { address, status, draw } = pageAt(url, shown, reader, site.owner, recorded);
      const frame = frameOf(shown, reader, site, address);
      const place = { origin: env.ORIGIN, path: address.path };
      const page = document(frame, files, place, look.frame(frame, draw(look)));
      return new Response(page, { status, headers: { ...HEADERS, "X-Robots-Tag": env.ROBOTS } });
    };
    try {
      return render(data, records);
    } catch (error) {
      // The collector is deployed on its own, so for a moment its data can have another form.
      console.error("The page data can't be shown.", error);
      return render(noData(SEED_CATALOG, reader.now), null);
    }
  },
} satisfies ExportedHandler<Env>;
