import { DEFAULTS } from "../domain/settings.ts";
import { document } from "../looks/document.ts";
import { Html } from "../looks/html.ts";
import { LOOKS } from "../looks/looks.ts";
import { noData, type PageData } from "../pages/data.ts";
import type { Records } from "../pages/engineering-data.ts";
import { frameOf, type Version } from "../pages/frame.ts";
import { currentPath } from "../pages/moved.ts";
import { SEED_CATALOG } from "../seed-catalog.ts";
import { readAssets } from "./assets.ts";
import { askContact, hasRequests, isContact, isMarkup } from "./contact.ts";
import { noteFallback, readData, readLook, readRecord, readRecords } from "./content.ts";
import { fileAt } from "./files.ts";
import { FILE_HEADERS, HEADERS, pageHeaders } from "./headers.ts";
import { ownerIn } from "./owner.ts";
import { pageAt } from "./pages.ts";
import { readerOf } from "./reader.ts";
import { answerSnapshot } from "./snapshot.ts";

export interface Env {
  /** Holds what the collector publishes, and the setting that chooses the look. */
  PAGES: KVNamespace;
  /** Holds what each poll found. The site reads the states alone. */
  SNAPSHOTS: Pick<R2Bucket, "head">;
  ASSETS: Fetcher;
  /** The site's own address, whichever one a request came to. */
  ORIGIN: string;
  /** What search engines may do with the pages. */
  ROBOTS: string;
  /** Takes the messages, and gives the page about contact its form. */
  CONTACT?: Fetcher;
  VERSION?: Version;
  /** The owner's name, paragraph and links, as JSON. */
  OWNER?: string;
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const contact = isContact(url.pathname);
    const reads = request.method === "GET" || request.method === "HEAD";
    if (!reads && !contact) {
      return new Response(null, { status: 405, headers: { ...HEADERS, Allow: "GET, HEAD" } });
    }
    const path = currentPath(url.pathname);
    if (path !== url.pathname) {
      url.pathname = path;
      return new Response(null, { status: 308, headers: { ...HEADERS, Location: url.href } });
    }
    if (contact && url.pathname !== "/contact") {
      const answer = await askContact(env.CONTACT, request);
      return answer ?? new Response(null, { status: 503, headers: HEADERS });
    }
    const reader = readerOf(request);
    if (url.pathname === "/api/snapshot") {
      return answerSnapshot(env.SNAPSHOTS, url.searchParams.get("at"), reader.now);
    }
    const record = await readRecord(env.PAGES, env.ASSETS, url.pathname);
    if (record !== undefined) {
      const headers = { ...FILE_HEADERS, "Content-Type": "application/json" };
      return new Response(JSON.stringify(record, null, 2), { headers });
    }
    const file = fileAt(url, env.ORIGIN, reader.now);
    if (file !== null) {
      const data = await readData(env.PAGES, reader.now);
      return answered(
        () => file(data),
        () => file(noData(SEED_CATALOG, reader.now)),
      );
    }
    const isEngineering = url.pathname === "/engineering";
    const [data, records, hasPipeline, live, assets] = await Promise.all([
      readData(env.PAGES, reader.now),
      isEngineering ? readRecords(env.PAGES, env.ASSETS) : {},
      isEngineering && hasRequests(env.CONTACT, url),
      readLook(env.PAGES, LOOKS),
      readAssets(env.ASSETS),
    ]);
    if (live === null) ctx.waitUntil(noteFallback(env.PAGES, reader.now));
    // An open page keeps its look when it brings itself up to date.
    const open = request.headers.get("Page-Style");
    const kept = Object.keys(LOOKS).find((one) => assets[one]?.style === open);
    const name = kept ?? live ?? DEFAULTS.look;
    const look = LOOKS[name];
    const files = assets[name];
    if (look === undefined || files === undefined) throw new Error(`No look is named ${name}.`);
    const answer = contact ? await askContact(env.CONTACT, request, name) : null;
    if (answer !== null && !isMarkup(answer)) return answer;
    const part = answer && new Html(await answer.text());
    const site = { owner: ownerIn(env.OWNER), version: env.VERSION };
    const render = (shown: PageData, recorded: Partial<Records>): Response => {
      const { address, status, draw } = pageAt(
        url,
        shown,
        reader,
        site.owner,
        recorded,
        part,
        hasPipeline,
      );
      const frame = frameOf(shown, reader, site, address);
      const place = { origin: env.ORIGIN, path: address.path };
      const page = document(frame, files, place, look.frame(frame, draw(look)));
      return new Response(page, {
        status: answer?.status ?? (reads ? status : 503),
        headers: pageHeaders(env.ROBOTS, answer?.headers),
      });
    };
    return answered(
      () => render(data, records),
      () => render(noData(SEED_CATALOG, reader.now), {}),
    );
  },
} satisfies ExportedHandler<Env>;

/** The answer with the page data, or the one without any while the data can't be shown. */
function answered(withData: () => Response, without: () => Response): Response {
  try {
    return withData();
  } catch (error) {
    // The collector is deployed on its own, so for a moment its data can have another form.
    console.error("The page data can't be shown.", error);
    return without();
  }
}
