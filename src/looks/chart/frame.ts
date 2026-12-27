import { COPY } from "../../pages/copy.ts";
import type { Frame } from "../../pages/frame.ts";
import { html, type Html } from "../html.ts";
import { card as sharedCard } from "../parts/card.ts";
import { frame as shared } from "../parts/frame.ts";

/** A sheet of chart paper with a trace on it. */
const logo = html`<svg
  class="logo"
  width="30"
  height="30"
  viewBox="0 0 30 30"
  fill="none"
  aria-hidden="true"
>
  <rect x="1" y="4" width="28" height="22" rx="3" />
  <g>
    <circle cx="4.2" cy="9" r="1.2" />
    <circle cx="4.2" cy="15" r="1.2" />
    <circle cx="4.2" cy="21" r="1.2" />
  </g>
  <path
    d="M8 18h4.5l2.2-7 3.4 10 2-6H26"
    stroke-width="2"
    stroke-linecap="round"
    stroke-linejoin="round"
  />
</svg>`;

const brand = { logo, name: html`${COPY.site}`, purpose: html`${COPY.purpose}` };

export const frame = (page: Frame, content: Html): Html => shared(page, brand, content);

export const card = (page: string): Html => sharedCard(brand, page);
