import type { Figure, Line } from "../../pages/engineering.ts";
import { html, type Html } from "../html.ts";

/** A figure is a link to the record it comes from. */
export const figure = (value: string | Figure): Html =>
  typeof value === "string"
    ? html`${value}`
    : html`<a class="figure" href="${value.source}">${value.text}</a>`;

export const line = (parts: Line): Html => html`${parts.map(figure)}`;
