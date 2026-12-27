import { html, type Html } from "../html.ts";

/** The size of the pictures for shared links, in pixels. */
export const CARD = { width: 1200, height: 630 };

/** The picture for shared links to a page: the site, the page and what the site is for. */
export const card = (page: string): Html => html`${page}`;
