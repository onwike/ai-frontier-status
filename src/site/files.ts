import { badge } from "../looks/badge.ts";
import { html } from "../looks/html.ts";
import { boardAt, type PageData } from "../pages/data.ts";
import { incidentData } from "../pages/incident-data.ts";
import { boardState } from "../pages/live-board.ts";
import { pathsOf } from "../pages/paths.ts";
import { statusData } from "../pages/status-data.ts";
import { FILE_HEADERS, MOMENT_HEADERS, SITEMAP_HEADERS } from "./headers.ts";

/** What a file is written from. */
interface Source {
  data: PageData;
  origin: string;
  now: Date;
  /** The entity in the address, such as product:openai/api. */
  entity: string | undefined;
}

interface File {
  type: string;
  headers: Readonly<Record<string, string>>;
  /** The text, or null while the page data has nothing for it. */
  write: (from: Source) => string | null;
  /** The status that comes with the text, when it isn't always 200. */
  status?: (from: Source) => number;
}

/** What stands beside the pages, for search engines and other sites. */
const FILES: Readonly<Record<string, File>> = {
  "/robots.txt": {
    type: "text/plain; charset=utf-8",
    headers: FILE_HEADERS,
    write: ({ origin }) => `User-agent: *\nAllow: /\n\nSitemap: ${origin}/sitemap.xml\n`,
  },
  "/sitemap.xml": {
    type: "application/xml; charset=utf-8",
    headers: SITEMAP_HEADERS,
    write: ({ data, origin }) =>
      html`<?xml version="1.0" encoding="UTF-8"?>
        <urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
          ${pathsOf(data.catalog).map((path) => html`<url><loc>${origin}${path}</loc></url>`)}
        </urlset>`.text,
  },
  "/badge.svg": {
    type: "image/svg+xml",
    headers: FILE_HEADERS,
    write: ({ data, now }) => badge(boardState(boardAt(data, now))).text,
  },
  "/api/incidents": {
    type: "application/json",
    headers: FILE_HEADERS,
    write: ({ data, entity }) =>
      data.polledAt === null ? null : JSON.stringify(incidentData(data, entity)),
  },
  "/api/status": {
    type: "application/json",
    headers: MOMENT_HEADERS,
    write: ({ data, now }) => JSON.stringify(statusData(data, now)),
    status: ({ data, now }) => (statusData(data, now).fresh ? 200 : 503),
  },
};

/** What writes the file at an address from the page data, or null when there is no such file. */
export function fileAt(
  { pathname, searchParams }: URL,
  origin: string,
  now: Date,
): ((data: PageData) => Response) | null {
  const file = FILES[pathname];
  if (file === undefined) return null;
  const headers = { ...file.headers, "Content-Type": file.type };
  const entity = searchParams.get("entity") || undefined;
  return (data) => {
    const from = { data, origin, now, entity };
    const text = file.write(from);
    if (text !== null) return new Response(text, { status: file.status?.(from) ?? 200, headers });
    return new Response(null, {
      status: 503,
      headers: { ...headers, "Cache-Control": "no-store" },
    });
  };
}
