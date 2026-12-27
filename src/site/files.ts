import { badge } from "../looks/badge.ts";
import { html } from "../looks/html.ts";
import { boardAt, type PageData } from "../pages/data.ts";
import { incidentData } from "../pages/incident-data.ts";
import { boardState } from "../pages/live-board.ts";
import { pathsOf } from "../pages/paths.ts";
import { FILE_HEADERS } from "./headers.ts";

/** What a file is written from. */
interface Source {
  data: PageData;
  origin: string;
  now: Date;
}

interface File {
  type: string;
  write: (from: Source) => string;
}

/** What stands beside the pages, for search engines and other sites. */
const FILES: Readonly<Record<string, File>> = {
  "/robots.txt": {
    type: "text/plain; charset=utf-8",
    write: ({ origin }) => `User-agent: *\nAllow: /\n\nSitemap: ${origin}/sitemap.xml\n`,
  },
  "/sitemap.xml": {
    type: "application/xml; charset=utf-8",
    write: ({ data, origin }) =>
      html`<?xml version="1.0" encoding="UTF-8"?>
        <urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
          ${pathsOf(data.catalog).map((path) => html`<url><loc>${origin}${path}</loc></url>`)}
        </urlset>`.text,
  },
  "/badge.svg": {
    type: "image/svg+xml",
    write: ({ data, now }) => badge(boardState(data, boardAt(data, now))).text,
  },
  "/api/incidents": {
    type: "application/json",
    write: ({ data }) => JSON.stringify(incidentData(data)),
  },
};

/** The file at an address, or null when there is none. */
export function fileAt(path: string, from: Source): Response | null {
  const file = FILES[path];
  if (file === undefined) return null;
  const headers = { ...FILE_HEADERS, "Content-Type": file.type };
  return new Response(file.write(from), { headers });
}
