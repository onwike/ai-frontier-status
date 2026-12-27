import type { Frame } from "../pages/frame.ts";
import { html, type Html } from "./html.ts";

/** Where a browser finds the parts of a look. */
export interface Assets {
  style: string;
  icon: string;
  script: string;
  /** The pictures for shared links, under the paths of their pages. */
  cards?: Record<string, string>;
}

/** Where a page stands. The path is empty for an address without a page. */
export interface Place {
  origin: string;
  path: string;
}

/** A whole page. The script comes first, so that the reader's theme is there before anything shows. */
export const document = (
  { title, description, zone }: Frame,
  assets: Assets,
  { origin, path }: Place,
  body: Html,
): string =>
  html`<!doctype html>
    <html lang="en" data-zone="${zone}">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>${title}</title>
        <meta name="description" content="${description}" />
        ${path !== "" && html`<link rel="canonical" href="${origin}${path}" />`}
        <link rel="icon" href="${assets.icon}" type="image/svg+xml" />
        <link rel="stylesheet" href="${assets.style}" />
        <script src="${assets.script}"></script>
      </head>
      <body>
        ${body}
      </body>
    </html> `.text;
