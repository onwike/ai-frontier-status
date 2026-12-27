import { html, type Html } from "../html.ts";
import type { Brand } from "./frame.ts";

/** The size of the pictures for shared links, in pixels. */
export const CARD = { width: 1200, height: 630 };

/**
 * The picture for shared links to a page: the site, the page and what the site is for. The name of a
 * product has a line of its own below its provider's.
 */
export const card = ({ logo, name, purpose }: Brand, page: string): Html =>
  html`<div class="share">
    ${logo}
    <p class="brand">${logo}<span>${name}</span></p>
    <h1>${page.split(" / ").map((line, index) => [index > 0 && html` /<br />`, line])}</h1>
    <p class="foot-purpose">${purpose}</p>
  </div>`;
