import { COPY } from "../../pages/copy.ts";
import type { LiveBoard, PlatformRow, ProviderRow, Trace } from "../../pages/live-board.ts";
import { html, type Html } from "../html.ts";
import { linePath, stateClass, stateLine, strip, tenth } from "../marks.ts";
import { counts, filters, panels, searchKey, title } from "../parts/board.ts";
import { history } from "../parts/history.ts";
import { timeline } from "../parts/timeline.ts";
import { ROW, WIDTH, wirePath } from "./wires.ts";

const { liveBoard: LINES } = COPY;

export function liveBoard(board: LiveBoard): Html {
  const platforms = level(board.platforms, board.providers);
  return html` ${hero(board)}
    <div class="sheet long">
      <div class="long-in">
        <div class="recorder">
          <section class="recorder-rows" aria-labelledby="providers">
            ${providersHead(board)}
            <ul class="rows" aria-label="${LINES.columns.providers}">
              ${board.providers.map(providerRow)}
              <li class="no-issues">${LINES.noIssues}</li>
            </ul>
          </section>
          ${wires(board.providers, platforms)}
          <section class="recorder-platforms" aria-labelledby="platforms">
            <div class="recorder-head platforms-head">
              <div>
                <p class="index">${LINES.platforms.index}</p>
                <h2 id="platforms">${LINES.platforms.heading}</h2>
              </div>
            </div>
            <div class="columns platforms-columns" aria-hidden="true">
              <span class="mono column">${LINES.platforms.column}</span>
            </div>
            <ul class="platforms" aria-label="${LINES.platforms.group}">
              ${platforms.map(platformRow)}
            </ul>
          </section>
        </div>
        <section class="recorder-foot" aria-labelledby="map">
          <h2 id="map" class="sr-only">${LINES.map}</h2>
          ${panels({ ...board, platforms }, marks)}
        </section>
      </div>
    </div>
    ${board.timeline && timeline(board.timeline)} ${history(board.history)}`;
}

/** Puts each platform level with the providers that run on it, so that fewer wires cross. */
function level(
  platforms: readonly PlatformRow[],
  providers: readonly ProviderRow[],
): PlatformRow[] {
  const rowOf = ({ id }: PlatformRow): number => {
    const rows = providers.flatMap((provider, row) =>
      provider.platforms.some((platform) => platform.id === id) ? [row] : [],
    );
    return rows.length === 0
      ? providers.length
      : rows.reduce((sum, row) => sum + row, 0) / rows.length;
  };
  return platforms.toSorted((a, b) => rowOf(a) - rowOf(b));
}

const hero = (board: LiveBoard): Html =>
  html` <section class="hero" aria-labelledby="headline">
    <div class="hero-text">
      <p class="kicker">${board.time}</p>
      ${title(board)}
    </div>
    <div class="sheet slip">
      <p>${LINES.lead}</p>
      ${counts(board)}
    </div>
  </section>`;

const providersHead = (board: LiveBoard): Html =>
  html` <div class="recorder-head">
      <div class="recorder-title">
        <p class="index">${LINES.providers.index}</p>
        <h2 id="providers">${LINES.providers.heading}</h2>
      </div>
      ${filters(board)} ${searchKey}
    </div>
    <div class="columns" aria-hidden="true">
      <span class="mono column">${LINES.columns.providers}</span
      ><span class="mono axis"
        ><span>${LINES.columns.start}</span><span>${LINES.columns.end}</span
        ><b class="probe-head">${LINES.columns.probe}</b></span
      ><span class="figures-head">${LINES.availability}<br />${LINES.nominal}</span>
    </div>`;

const providerRow = (provider: ProviderRow): Html => {
  const { id, code, name, state, change, platforms, availability, probe } = provider;
  return html` <li
    class="row ${stateClass(state)}"
    data-node="${id}"
    data-links="${platforms.map((platform) => platform.id).join(" ")}"
  >
    <div class="who">
      <div class="who-in">
        <span class="tile mono" aria-hidden="true">${code}</span>
        ${pick(provider, stateLine(state))}
        <span class="chips mono" aria-hidden="true"
          >${platforms.map(
            (platform) =>
              html`<span class="${platform.troubled && "troubled"}">${platform.code}</span>`,
          )}</span
        >
      </div>
      <p class="meta change">${change}</p>
    </div>
    <div class="trace">
      <div class="trace-in">
        ${probeDrawing(probe)}${strip(provider.quarters, provider.quartersLabel)}
      </div>
      ${pen(probe)}
    </div>
    <div class="figures">
      <div>
        <b class="mono">${availability}</b><span class="figure-name">${LINES.availability}</span>
      </div>
      ${probe !== null && "nominal" in probe && html`<div><span class="mono">${probe.nominal}</span><span class="figure-name">${LINES.nominal}</span></div>`}
    </div>
    <div class="row-keys">
      <a class="key" href="/${id}" aria-label="${COPY.detailsFor(name)}">${COPY.details}</a>
    </div>
  </li>`;
};

/** The name and the state of a row, as the button that selects it on the map. */
const pick = ({ id, name, panel }: ProviderRow | PlatformRow, state: Html): Html =>
  html`<h3>
    <button
      class="pick"
      type="button"
      aria-pressed="false"
      aria-label="${panel.hint}"
      data-select="${id}"
    >
      <span class="name">${name}</span> ${state}
    </button>
  </h3>`;

/** The highest response time that a trace still shows in full, in milliseconds. */
const TRACE_TOP = 1200;
const traceY = (ms: number): number => 42 - (Math.min(ms, TRACE_TOP) / TRACE_TOP) * 38;

function probeDrawing(probe: ProviderRow["probe"]): Html {
  if (probe === null) return html`<p class="no-trace"></p>`;
  if ("word" in probe) {
    const line = probe.word === "Down" && "dashed";
    return html`<p class="no-trace ${line}"><span>${probe.word}</span></p>`;
  }
  const { quarters, label } = probe;
  const from = calmUntil(probe);
  const x = (index: number) => (index * 240) / (quarters.length - 1);
  const calm = linePath(quarters.slice(0, from + 1), x, traceY);
  const troubled = linePath(quarters.slice(from), (index) => x(index + from), traceY);
  return html`<svg
    class="ink"
    role="img"
    aria-label="${label}"
    viewBox="0 0 240 44"
    preserveAspectRatio="none"
  >
    <path class="calm" d="${calm}" />
    ${from < quarters.length && html`<path class="troubled" d="${troubled}" />`}
  </svg>`;
}

const calmUntil = ({ quarters, troubledFrom }: Trace): number => troubledFrom ?? quarters.length;

/** The arm of the probe, whose pen rests on the end of the trace. */
function pen(probe: ProviderRow["probe"]): Html | null {
  if (probe === null || ("word" in probe && probe.word === "Restricted")) return null;
  const last = "word" in probe ? undefined : probe.quarters.findLast((ms) => ms !== null);
  const y = tenth(last === undefined ? 30 : 9 + (traceY(last) * 42) / 44);
  const tone = "word" in probe ? "down" : probe.troubledFrom !== null && "troubled";
  return html`<svg class="arm ${tone}" height="75" aria-hidden="true">
    <line x1="5" x2="100%" y1="${y}" y2="${y}" />
    <circle cx="5" cy="${y}" r="5.75" />
  </svg>`;
}

const platformRow = (platform: PlatformRow): Html => {
  const { id, code, state, stateText, providers, panel } = platform;
  return html` <li
    class="platform ${stateClass(state)}"
    data-node="${id}"
    data-links="${providers.map((provider) => provider.id).join(" ")}"
  >
    <span class="tile round mono" aria-hidden="true">${code}</span>
    ${pick(platform, stateLine(state, stateText))}
    <span class="chips mono" aria-hidden="true"
      >${providers.map((provider) => html`<span>${provider.code}</span>`)}</span
    >
    <span class="sr-only">${panel.text}</span>
  </li>`;
};

function wires(providers: readonly ProviderRow[], platforms: readonly PlatformRow[]): Html {
  const height = providers.length * ROW;
  const step = height / platforms.length;
  const rowY = (row: number) => row * ROW + ROW / 2 + 1;
  const platformY = (index: number) => Math.round((index + 0.5) * step) + 1;
  const all = providers.flatMap((provider, row) =>
    provider.platforms.map(({ id, reached }) => ({
      from: provider.id,
      to: id,
      reached,
      path: wirePath(rowY(row), platformY(platforms.findIndex((platform) => platform.id === id))),
    })),
  );
  // Wires that carry trouble lie over the others.
  const ordered = all.toSorted((a, b) => Number(a.reached) - Number(b.reached));
  return html`<svg class="wires" width="${WIDTH}" height="${height + 2}" aria-hidden="true">
    ${ordered.map(({ from, to, reached, path }) => html`<path class="wire ${reached && "troubled"}" pathLength="1" d="${path}" data-from="${from}" data-to="${to}" />`)}
    ${ordered.filter(({ reached }) => reached).map(({ from, to, path }, index) => packet(from, to, path, index))}
    ${providers.map((provider, row) => provider.platforms.length > 0 && html`<circle class="end ${provider.state !== "Operational" && stateClass(provider.state)}" cx="8" cy="${rowY(row)}" r="5" data-end="${provider.id}" />`)}
    ${platforms.map(({ id, state }, index) => html`<circle class="end ${state !== "Operational" && `filled ${stateClass(state)}`}" cx="${WIDTH - 10}" cy="${platformY(index)}" r="5" data-end="${id}" />`)}
  </svg>`;
}

/** A dot that runs from a platform in trouble to a provider it reaches, four times. */
function packet(from: string, to: string, path: string, index: number): Html {
  const timing = html`begin="${tenth(1.3 + index * 0.35)}s" dur="1.8s" repeatCount="4"`;
  return html`<circle class="packet" r="4" opacity="0" data-from="${from}" data-to="${to}"
    ><animateMotion
      ${timing}
      path="${path}"
      keyPoints="1;0"
      keyTimes="0;1"
      calcMode="linear" /><animate
      ${timing}
      attributeName="opacity"
      values="0;1;1;0"
      keyTimes="0;0.12;0.88;1"
  /></circle>`;
}

/** How the wires and the probe's pen look. */
const marks = {
  wire: html`<svg width="20" height="8" aria-hidden="true">
    <path class="wire" d="M0 4h20" />
  </svg>`,
  probe: html`<svg class="legend-probe" width="22" height="14" aria-hidden="true">
    <path d="M3 7h15" />
    <circle cx="4" cy="7" r="3.4" />
    <rect x="17" width="4" height="14" />
  </svg>`,
};
