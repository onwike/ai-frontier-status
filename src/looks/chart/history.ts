import { COPY } from "../../pages/copy.ts";
import type { HistoryChart, Plot } from "../../pages/history-chart.ts";
import { html, type Html } from "../html.ts";
import { ICONS } from "../icons.ts";
import { hatchOf, runsOf, stateClass, tenth } from "../marks.ts";

const { liveBoard: LINES } = COPY;
const WIDTH = 1000;
const HEIGHT = 200;

export function history({ ranges, full, narrow }: HistoryChart): Html {
  const last = full.bars.at(-1);
  return html` <section class="sheet history" aria-labelledby="history">
    <div class="sheet-head">
      <div>
        <p class="index">${LINES.history.index}</p>
        <h2 id="history">${LINES.history.heading}</h2>
      </div>
      <div class="choices" role="group" aria-label="${LINES.range}">
        ${ranges.map(({ range, label, current }) => html`<a href="?range=${range}#history" ${current && html` aria-current="true"`} data-range>${label}</a>`)}
      </div>
    </div>
    <div class="history-in">
      <div class="reading">
        <p>
          <b class="mono ${stateClass(last?.state ?? null)}" data-value>${last?.value}</b
          ><span class="mono meta" data-time>${last?.time}</span>
        </p>
        <div class="reading-keys scripted">
          <button class="key" type="button" aria-label="${LINES.earlier.label}" data-step="-1">
            ${ICONS.earlier}${LINES.earlier.name}</button
          ><button class="key" type="button" aria-label="${LINES.later.label}" data-step="1">
            ${LINES.later.name}${ICONS.later}
          </button>
        </div>
        <p class="meta scripted">${LINES.reading}</p>
      </div>
      <div class="plots">
        ${plot(full, "full")}${plot(narrow, "narrow")}
        <details class="behind">
          <summary>${LINES.table}</summary>
          <div class="behind-in" role="region" aria-labelledby="history" tabindex="0">
            <table>
              <thead>
                <tr>
                  <th scope="col">${LINES.columnsOfTable.time}</th>
                  <th scope="col">${LINES.columnsOfTable.availability}</th>
                </tr>
              </thead>
              <tbody>
                ${full.bars.map(
                  ({ time, value }) =>
                    html`<tr>
                      <th scope="row">${time}</th>
                      <td>${value}</td>
                    </tr>`,
                )}
              </tbody>
            </table>
          </div>
        </details>
      </div>
    </div>
  </section>`;
}

function plot({ bars, floor, axis, ticks, label }: Plot, size: "full" | "narrow"): Html {
  const width = WIDTH / bars.length;
  const points = bars.map(({ time, value, state }) => `${time}|${value}|${stateClass(state)}`);
  const place = html`x="${tenth(WIDTH - width)}" width="${tenth(width)}" height="${HEIGHT}"`;
  return html`<div class="plot ${size}">
    <div class="plot-axis mono" aria-hidden="true">
      ${axis.map((text) => html`<span>${text}</span>`)}
    </div>
    <svg
      role="img"
      aria-label="${label}"
      viewBox="0 0 ${WIDTH} ${HEIGHT}"
      preserveAspectRatio="none"
      data-points="${points.join(";")}"
    >
      <rect class="cursor" ${place} />
      <path class="top" d="${topLine(bars, width)}" />
      ${(["Operational", "Degraded", "Down"] as const).map((state) => {
        const path = barsPath(bars, state, floor, width);
        const pattern = hatchOf(state);
        return html`${path !== "" && html`<path class="${stateClass(state)}" d="${path}" />${pattern !== null && html`<path d="${path}" fill="${pattern}" />`}`}`;
      })}
      <rect class="cursor-line" ${place} />
    </svg>
    <div class="plot-ticks mono" aria-hidden="true">
      ${ticks.map((text) => html`<span>${text}</span>`)}
    </div>
  </div>`;
}

/** The line at 100%, which stops where there's no reading. */
const topLine = (bars: Plot["bars"], width: number): string =>
  runsOf(bars.map(({ share }) => share !== null))
    .map(({ value, from, length }) =>
      value ? `M${tenth(from * width)} 1h${tenth(length * width)}` : "",
    )
    .join("");

/** What is missing from 100% hangs down from the top. */
function barsPath(bars: Plot["bars"], state: string, floor: number, width: number): string {
  return bars
    .map((bar, index) => {
      if (bar.share === null || bar.share === 1 || bar.state !== state) return "";
      const height = Math.max(2, (((1 - bar.share) * 100) / (100 - floor)) * HEIGHT);
      const wide = tenth(width * 0.76);
      return `M${tenth(index * width + width * 0.12)} 0h${wide}v${tenth(height)}h-${wide}Z`;
    })
    .join("");
}
