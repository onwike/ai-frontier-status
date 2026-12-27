import { COPY } from "../../pages/copy.ts";
import type { Frame } from "../../pages/frame.ts";
import { html, type Html } from "../html.ts";
import { card as sharedCard } from "../parts/card.ts";
import { frame as shared } from "../parts/frame.ts";

/** A provider on its way around the probe. */
const logo = html`<svg
  class="logo"
  width="28"
  height="28"
  viewBox="0 0 28 28"
  fill="none"
  aria-hidden="true"
>
  <circle class="logo-ring" cx="14" cy="14" r="12" />
  <circle class="logo-inner" cx="14" cy="14" r="6.5" stroke-dasharray="2 2.4" />
  <circle class="logo-core" cx="14" cy="14" r="2.4" />
  <circle class="logo-provider" cx="23.2" cy="7.6" r="2.6" />
</svg>`;

/** The line with a part of it in the display type. */
function setApart(line: string, part: string): Html {
  const [before = "", after = ""] = line.split(part);
  return html`${before}<i>${part}</i>${after}`;
}

const brand = {
  logo,
  name: setApart(COPY.site, "Frontier"),
  purpose: setApart(COPY.purpose, "for frontier AI providers."),
};

export const frame = (page: Frame, content: Html): Html => shared(page, brand, content);

export const card = (page: string): Html => sharedCard(brand, page);
