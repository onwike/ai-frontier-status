import { COPY } from "../../pages/copy.ts";
import type { Detail } from "../../pages/detail.ts";
import type { ProbeCard, ProbeChart } from "../../pages/probe-card.ts";
import { html, type Html } from "../html.ts";
import { ICONS } from "../icons.ts";
import { type areaPath, linePath, tenth } from "../marks.ts";
import { behind } from "./table.ts";

const { probe: LINES, requests: REQUESTS } = COPY.detail;
type Result = keyof typeof LINES.classes;

/** Draws what lies between the line of the response times and the foot of the chart. */
export type Area = (...line: Parameters<typeof areaPath>) => Html;

/** What the board's own checks found. */
export const checks = ({ probe: card, requests }: Detail, area?: Area): Html =>
  html`<div class="half">
    ${card && probe(card, area)}
    ${
      requests.length > 0 &&
      html`<div class="half-head">
          <h3>${REQUESTS.heading}</h3>
          <span class="tag">${LINES.tag}</span>
        </div>
        ${row(requests)}`
    }
  </div>`;

const probe = (
  { heading, product, result, figures, chart }: NonNullable<Detail["probe"]>,
  area?: Area,
): Html =>
  html`<div class="half-head">
      <h3 id="probe">${heading}</h3>
      <span class="tag">${LINES.tag}</span>
    </div>
    ${
      (product !== null || result !== null) &&
      html`<p class="probed">
        ${product && html`<a class="name" href="${product.href}">${product.name}</a>`}
        ${result && html`${code(result)}<span>${result}</span>`}
      </p>`
    }
    ${figures.length > 0 && row(figures)} ${chart && drawing(chart, area)}`;

const row = (figures: ProbeCard["figures"]): Html =>
  html`<dl class="figures-row">
    ${figures.map(
      ({ value, name }) =>
        html`<div>
          <dt>${name}</dt>
          <dd class="mono">${value}</dd>
        </div>`,
    )}
  </dl>`;

const WIDTH = 480;
const HEIGHT = 150;

function drawing({ points, top, axis, ticks, label }: ProbeChart, area?: Area): Html {
  const width = WIDTH / points.length;
  const x = (index: number) => (index + 0.5) * width;
  const y = (ms: number) => HEIGHT - (ms / top) * HEIGHT;
  const last = points.at(-1);
  const medians = points.map(({ median }) => median);
  const place = html`x="${tenth(WIDTH - width)}" width="${tenth(width)}" height="${HEIGHT}"`;
  const read = points.map(({ time, value, slow }) =>
    [time, value, slow === null ? "" : "degraded"].join("|"),
  );
  return html`<figure class="probe-chart">
    <div class="probe-plot">
      <div class="probe-axis mono" aria-hidden="true">
        ${axis.map((text) => html`<span>${text}</span>`)}
      </div>
      <svg
        role="img"
        aria-label="${label}"
        viewBox="0 0 ${WIDTH} ${HEIGHT}"
        preserveAspectRatio="none"
        data-points="${read.join(";")}"
      >
        <rect class="cursor" ${place} />
        ${points.map(({ slow }, index) => slow !== null && html`<path class="slow" d="M${tenth(x(index))} ${HEIGHT}V${tenth(y(slow))}" />`)}
        ${area?.(medians, x, y, HEIGHT)}
        <path class="calm" d="${linePath(medians, x, y)}" />
        <rect class="cursor-line" ${place} />
      </svg>
      <div class="probe-ticks mono" aria-hidden="true">
        ${ticks.map((text) => html`<span>${text}</span>`)}
      </div>
    </div>
    <figcaption>
      <p class="mono">
        <span data-time>${last?.time}</span>: <span data-value>${last?.value}</span>
      </p>
      <div class="reading-keys scripted">
        <button class="key" type="button" aria-label="${LINES.earlier}" data-step="-1">
          ${ICONS.earlier}${COPY.liveBoard.earlier.name}</button
        ><button class="key" type="button" aria-label="${LINES.later}" data-step="1">
          ${COPY.liveBoard.later.name}${ICONS.later}
        </button>
      </div>
    </figcaption>
    ${behind(
      "probe",
      [COPY.columns.time, COPY.liveBoard.nominal],
      points.map(({ time, value }) => [time, value]),
    )}
  </figure>`;
}

const TONES: Record<Result, string> = {
  Reachability: "operational",
  Authenticated: "neutral",
  Restricted: "unknown",
  Down: "down",
};

const code = (result: Result): Html =>
  html`<span class="code mono ${TONES[result]}" aria-hidden="true"
    >${LINES.classes[result].code}</span
  >`;

/** What each result means. The script turns the list into tabs, the present result first in view. */
export function results(present: ProbeCard["result"]): Html {
  const all = Object.keys(LINES.classes) as Result[];
  const open = present ?? "Reachability";
  return html` <section class="sheet" aria-labelledby="results">
    <div class="sheet-head">
      <h2 id="results">${LINES.results}</h2>
      <div class="choices scripted" role="tablist" aria-label="${LINES.list}">
        ${all.map(
          (result) =>
            html`<button
              id="result-${result.toLowerCase()}"
              type="button"
              role="tab"
              aria-selected="${String(result === open)}"
              aria-controls="about-${result.toLowerCase()}"
              ${result === open && html`data-first`}
            >
              ${result}
            </button>`,
        )}
      </div>
    </div>
    ${all.map(
      (result) =>
        html`<div
          id="about-${result.toLowerCase()}"
          class="result"
          role="tabpanel"
          aria-labelledby="result-${result.toLowerCase()}"
        >
          ${code(result)}
          <p>${LINES.classes[result].text}</p>
        </div>`,
    )}
  </section>`;
}
