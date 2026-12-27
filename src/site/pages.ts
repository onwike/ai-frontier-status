import { html, type Html } from "../looks/html.ts";
import type { Look } from "../looks/look.ts";
import type { PageData } from "../pages/data.ts";
import type { Reader } from "../pages/time.ts";

export interface Page {
  status: 200 | 404;
  draw: (look: Look) => Html;
}

export const pageAt: (url: URL, data: PageData, reader: Reader) => Page = () => ({
  status: 404,
  draw: () => html``,
});
