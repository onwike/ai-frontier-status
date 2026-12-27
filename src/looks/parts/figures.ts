import type { Figure, Line, Share, Stat } from "../../pages/engineering.ts";
import { html, type Html } from "../html.ts";
import { stateClass, tenth } from "../marks.ts";

/** A figure is a link to the record it comes from. */
export const figure = (value: string | Figure): Html =>
  typeof value === "string"
    ? html`${value}`
    : html`<a class="figure" href="${value.source}">${value.text}</a>`;

export const line = (parts: Line): Html => html`${parts.map(figure)}`;

/** Figures with their names, side by side. */
export const stats = (all: readonly Stat[]): Html =>
  html`<dl class="stats">
    ${all.map(
      ({ name, value, state }) =>
        html`<div>
          <dt>${name}</dt>
          <dd class="mono ${state && stateClass(state)}">${figure(value)}</dd>
        </div>`,
    )}
  </dl>`;

/** A share as a bar, and in words. */
export const share = ({ share: part, state, line: words }: Share): Html =>
  html`<svg class="meter mark" viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true">
      <rect class="${stateClass(state)}" width="${tenth(part * 100)}" height="10" />
    </svg>
    <p>${line(words)}</p>`;
