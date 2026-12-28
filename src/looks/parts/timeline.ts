import type { Timeline } from "../../pages/trouble.ts";
import { html, type Html } from "../html.ts";
import { tenth } from "../marks.ts";

/**
 * How trouble went from a platform to the providers, each moment placed by its time. `letters` is
 * about how many of them fit along the line in the narrowest window that shows the drawing.
 */
export function timeline({ title, range, line, minutes, points }: Timeline, letters: number): Html {
  const x = (minute: number) => `${tenth((minute / minutes) * 100)}%`;
  const last = points.at(-1)?.minute ?? 0;
  const first = points[0]?.minute ?? 0;
  // The names stand below the line and above it in turn, and further down where two would meet.
  const ends: number[] = [];
  const moments = points.map(({ names, time, minute }, index) => {
    const share = minute / minutes;
    const [anchor, before] =
      share < 0.2 ? ["start", 0] : share > 0.8 ? ["end", 1] : ["middle", 0.5];
    const length = names.length + time.length + 2;
    const start = share * letters - before * length;
    let row = index % 2;
    while ((ends[row] ?? -Infinity) > start) row = Math.max(row + 1, 2);
    ends[row] = start + length;
    return html`<circle class="${index === 0 && "first"}" cx="${x(minute)}" cy="43.5" r="8" /><text
        x="${x(minute)}"
        y="${[78, 18][row] ?? 58 + row * 20}"
        text-anchor="${anchor}"
        ><tspan class="spread-name">${names}</tspan>
        <tspan class="mono spread-time">${time}</tspan></text
      >`;
  });
  return html` <section class="sheet spread" id="spread" aria-labelledby="spread-title">
    <div>
      <h2 id="spread-title">${title}</h2>
      <p class="mono meta">${range}</p>
    </div>
    <div>
      <svg class="spread-line" width="100%" height="${48 + ends.length * 20}" aria-hidden="true">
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
        ${moments}
      </svg>
      <ol class="spread-list">
        ${points.map(({ names, time }) => html`<li><span class="mono meta">${time}</span> <strong>${names}</strong></li>`)}
      </ol>
    </div>
    <p>${line}</p>
  </section>`;
}
