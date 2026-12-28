import { COPY } from "../../pages/copy.ts";
import type { LiveBoard, PlatformRow, ProviderRow, Trace } from "../../pages/live-board.ts";
import { html, type Html } from "../html.ts";
import { areaPath, linePath, stateClass, stateLine, strip } from "../marks.ts";
import { counts, filters, replayKey, searchKey, title } from "../parts/board.ts";
import { history } from "../parts/history.ts";
import { timeline } from "../parts/timeline.ts";
import { map } from "./map.ts";

const { liveBoard: LINES } = COPY;

export const liveBoard = (board: LiveBoard): Html =>
  html` <div class="board">
    <section class="hero" aria-labelledby="headline">
      <p class="kicker">${board.time}</p>
      <p>${LINES.lead}</p>
      ${title(board)}
      <div class="tally">${counts(board)}</div>
      ${searchKey} ${replayKey(board)}
    </section>
    <section class="part" aria-labelledby="providers">
      <div class="part-head">
        <div>
          <p class="index">${LINES.providers.index}</p>
          <h2 id="providers">${LINES.providers.heading}</h2>
        </div>
        ${filters(board)}
      </div>
      <ul class="rows">
        ${board.providers.map(providerCard)}
        <li class="card no-issues">${LINES.noIssues}</li>
      </ul>
    </section>
    ${board.timeline && timeline(board.timeline, 50)} ${map(board)}
    <section class="part" aria-labelledby="platforms">
      <div class="part-head">
        <div>
          <p class="index">${LINES.platforms.index}</p>
          <h2 id="platforms">${LINES.platforms.heading}</h2>
        </div>
      </div>
      <ul class="platforms">
        ${board.platforms.map(platformCard)}
      </ul>
    </section>
    ${history(board.history)}
  </div>`;

const details = (href: string, name: string): Html =>
  html`<a class="key" href="${href}" aria-label="${COPY.detailsFor(name)}">${COPY.details}</a>`;

const providerCard = (provider: ProviderRow): Html => {
  const { id, code, name, state, change, availability, probe } = provider;
  return html` <li class="card row ${stateClass(state)}">
    <div class="card-head">
      <span class="tile mono" aria-hidden="true">${code}</span>
      <h3 class="name">${name}</h3>
      ${stateLine(state)}
    </div>
    <div class="figures">
      <p><b class="mono">${availability}</b><span class="meta">${LINES.availability}</span></p>
      ${probe !== null && "nominal" in probe && html`<p><span class="mono">${probe.nominal}</span><span class="meta">${LINES.nominal}</span></p>`}
    </div>
    ${probe && ("word" in probe ? html`<p class="no-trace"><span>${probe.word}</span></p>` : trace(probe))}
    <div class="card-end">
      ${strip(provider.quarters, provider.quartersLabel)}
      <p class="strip-ends mono" aria-hidden="true">
        <span>${LINES.columns.start}</span><span>${LINES.columns.end}</span>
      </p>
      <div class="card-foot">
        <p class="meta change">${change}</p>
        ${details(`/${id}`, name)}
      </div>
    </div>
  </li>`;
};

/** The highest response time that a trace still shows in full, in milliseconds. */
const TRACE_TOP = 1200;

function trace({ quarters, label }: Trace): Html {
  const x = (index: number) => (index * 240) / (quarters.length - 1);
  const y = (ms: number) => 42 - (Math.min(ms, TRACE_TOP) / TRACE_TOP) * 38;
  return html`<svg
    class="ink"
    role="img"
    aria-label="${label}"
    viewBox="0 0 240 44"
    preserveAspectRatio="none"
  >
    <path class="base" d="M0 43.5h240" />
    <path class="area" d="${areaPath(quarters, x, y, 44)}" />
    <path class="line" d="${linePath(quarters, x, y)}" />
  </svg>`;
}

const platformCard = (platform: PlatformRow): Html => {
  const { id, code, name, state, stateText, lastReading, providers, panel } = platform;
  return html` <li class="card platform ${stateClass(state)}">
    <div class="card-head">
      <span class="tile mono" aria-hidden="true">${code}</span>
      <h3 class="name">${name}</h3>
    </div>
    ${stateLine(state, stateText)} ${lastReading && html`<p class="meta change">${lastReading}</p>`}
    <p class="chips mono" aria-hidden="true">
      ${providers.map((provider) => html`<span>${provider.code}</span>`)}
    </p>
    <p class="sr-only">${panel.text}</p>
    ${details(`/platforms/${id}`, name)}
  </li>`;
};
