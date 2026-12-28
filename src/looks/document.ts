import { COPY } from "../pages/copy.ts";
import type { Frame } from "../pages/frame.ts";
import { html, type Html } from "./html.ts";
import { CARD } from "./parts/card.ts";

/** Where a browser finds the parts of a look. */
export interface Assets {
  style: string;
  /** The styles that only the engineering page needs. */
  engineering?: string;
  /** The font of the headings, which loads before the browser has read the style. */
  font: string;
  icon: string;
  script: string;
  /** The pictures for shared links, under the paths of their pages. */
  cards?: Record<string, string>;
}

/** What the head of a page says. */
type Head = Pick<Frame, "title" | "description" | "zone">;

/** Where a page stands. The path is empty for an address without a page. */
export interface Place {
  origin: string;
  path: string;
}

/** A whole page. The script comes first, so that the reader's theme is there before anything shows. */
export const document = (head: Head, assets: Assets, place: Place, body: Html): string =>
  html`<!doctype html>
    <html lang="en" data-zone="${head.zone}">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>${head.title}</title>
        <meta name="description" content="${head.description}" />
        ${place.path !== "" && links(head, assets, place)}
        <link rel="icon" href="${assets.icon}" type="image/svg+xml" />
        <link rel="preload" href="${assets.font}" as="font" type="font/woff2" crossorigin />
        <link rel="stylesheet" href="${assets.style}" />
        ${
          place.path === "/engineering" &&
          html`<link rel="stylesheet" href="${assets.engineering}" />`
        }
        <script src="${assets.script}"></script>
      </head>
      <body>
        ${body}
      </body>
    </html> `.text;

/** What search engines and the sites where people share a page read about it. */
function links({ title, description }: Head, { cards }: Assets, { origin, path }: Place): Html {
  const own = cards?.[path];
  // A page without a card of its own has the one of the board.
  const card = own ?? cards?.["/"];
  const shown = own === undefined ? COPY.site : title;
  return html`<link rel="canonical" href="${origin}${path}" />
    <meta property="og:type" content="website" />
    <meta property="og:url" content="${origin}${path}" />
    <meta property="og:title" content="${title}" />
    <meta property="og:description" content="${description}" />
    ${
      card !== undefined &&
      html`<meta property="og:image" content="${origin}${card}" />
        <meta property="og:image:width" content="${CARD.width}" />
        <meta property="og:image:height" content="${CARD.height}" />
        <meta property="og:image:alt" content="${shown}. ${COPY.purpose}" />`
    }
    <meta name="twitter:card" content="summary_large_image" />`;
}
