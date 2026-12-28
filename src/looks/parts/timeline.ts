import type { Timeline } from "../../pages/trouble.ts";
import { html, type Html } from "../html.ts";
import { tenth } from "../marks.ts";

/** How trouble went from a platform to the providers, each moment placed by its time. */
export function timeline({ title, range, line, minutes, points }: Timeline): Html {
  const x = (minute: number) => `${tenth((minute / minutes) * 100)}%`;
  const last = points.at(-1)?.minute ?? 0;
  const first = points[0]?.minute ?? 0;
  return html` <section class="sheet spread" id="spread" aria-labelledby="spread-title">
    <div>
      <h2 id="spread-title">${title}</h2>
      <p class="mono meta">${range}</p>
    </div>
    <div>
      <svg class="spread-line" width="100%" height="88" aria-hidden="true">
        <line class="spread-base" x1="0" x2="100%" y1="43.5" y2="43.5" />
        ${Array.from({ length: minutes + 1 }, (_, minute) => html`<line class="spread-tick" x1="${x(minute)}" x2="${x(minute)}" y1="44" y2="${minute % 5 === 0 ? 53 : 49}" />`)}
        <line
          class="spread-reach"
          pathLength="1"
          x1="${x(first)}"
          x2="${x(last)}"
          y1="43.5"
          y2="43.5"
        />
        ${points.map(({ names, time, minute }, index) => {
          const share = minute / minutes;
          const anchor = share < 0.2 ? "start" : share > 0.8 ? "end" : "middle";
          return html`<circle
              class="${index === 0 && "first"}"
              cx="${x(minute)}"
              cy="43.5"
              r="8"
            /><text x="${x(minute)}" y="${index % 2 === 0 ? 78 : 18}" text-anchor="${anchor}"
              ><tspan class="spread-name">${names}</tspan>
              <tspan class="mono spread-time">${time}</tspan></text
            >`;
        })}
      </svg>
      <ol class="spread-list">
        ${points.map(({ names, time }) => html`<li><span class="mono meta">${time}</span> <strong>${names}</strong></li>`)}
      </ol>
    </div>
    <p>${line}</p>
  </section>`;
}
