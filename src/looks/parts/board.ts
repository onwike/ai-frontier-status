import { COPY } from "../../pages/copy.ts";
import type { LiveBoard, PlatformRow, ProviderRow } from "../../pages/live-board.ts";
import { html, type Html } from "../html.ts";
import { ICONS } from "../icons.ts";
import { hatch, hatchOf, stateClass, stateLine } from "../marks.ts";

const { liveBoard: LINES } = COPY;

/** The headline and the sentences below it. The words that name the status stand out. */
export function title({ headline, overview, tone }: LiveBoard): Html {
  const mark = (text: string) => html`<span class="marked ${stateClass(tone)}">${text}</span>`;
  return html` <h1 id="headline">
      ${headline.lead}
      ${headline.mark ? mark(headline.marked) : html`<span>${headline.marked}</span>`}
    </h1>
    ${overview.length > 0 && html`<p class="lead">${overview.map((sentence, index) => html`${index > 0 && " "}${sentence.mark ? mark(sentence.text) : sentence.text}`)}</p>`}`;
}

/** How many providers are in each state, as a bar and as numbers. */
export function counts({ counts: all }: LiveBoard): Html {
  const sorted = all.flatMap(({ state, count }) => Array.from({ length: count }, () => state));
  return html` <svg
      class="meter mark"
      viewBox="0 0 ${sorted.length * 50} 12"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      ${sorted.map((state, index) => {
        const place = html`x="${index * 50}" width="47" height="12"`;
        return html`<rect class="${stateClass(state)}" ${place} />${hatch(hatchOf(state), place)}`;
      })}
    </svg>
    <ul class="counts">
      ${all.map(({ state, count }) => html`<li class="${count > 0 && stateClass(state)}"><b class="mono">${count}</b><span class="meta">${state}</span></li>`)}
    </ul>`;
}

export const filters = ({ providers, issues }: LiveBoard): Html =>
  html`<div class="choices scripted" role="group" aria-label="${LINES.filter}">
    <button type="button" aria-pressed="true" data-filter="all">All ${providers.length}</button>
    <button type="button" aria-pressed="false" data-filter="issues" data-say="${issues}">
      ${LINES.issuesOnly}
    </button>
  </div>`;

export const searchKey: Html = html`<button
  class="key scripted"
  type="button"
  aria-haspopup="dialog"
  data-search
>
  ${ICONS.search}${COPY.search.open}
</button>`;

/** Leads to the last cascade while nothing is in trouble. */
export const replayKey = ({ timeline }: LiveBoard): Html | false =>
  timeline?.isPast === true && html`<a class="key" href="#spread" data-replay>${LINES.replay}</a>`;

/** What the map says: the legend, or the provider or platform that the reader has selected. */
export function panels(
  { providers, platforms }: Pick<LiveBoard, "providers" | "platforms">,
  marks: { wire: Html; probe: Html },
): Html {
  const one = ({ id, name, state, panel }: ProviderRow | PlatformRow, href: string) =>
    html` <div
      class="panel"
      data-panel="${id}"
      data-say="${name}, ${state.toLowerCase()}. ${panel.text}"
      hidden
    >
      <strong>${name}</strong>${stateLine(state)}
      <p>${panel.text}</p>
      <a class="key" href="${href}" aria-label="${COPY.detailsFor(name)}">${COPY.details}</a
      ><button class="key" type="button" data-clear>${LINES.clear}</button>
    </div>`;
  return html` <div class="panel" data-panel="">
      <p class="scripted">${LINES.select}</p>
      <ul class="legend">
        ${(["Operational", "Degraded", "Down", "Unknown"] as const).map((state) => html`<li>${stateLine(state)}</li>`)}
        <li class="legend-wire">${marks.wire}${COPY.dependsOn}</li>
        <li>${marks.probe}${LINES.columns.probe}</li>
      </ul>
    </div>
    ${providers.map((provider) => one(provider, `/${provider.id}`))}
    ${platforms.map((platform) => one(platform, `/platforms/${platform.id}`))}`;
}
