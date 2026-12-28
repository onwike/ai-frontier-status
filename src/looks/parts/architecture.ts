import { COPY } from "../../pages/copy.ts";
import type { EngineeringPage, Part, Stage } from "../../pages/engineering.ts";
import { html, type Html } from "../html.ts";
import { glyph, halves, stateClass } from "../marks.ts";
import { figure, line } from "./figures.ts";

const { flow: LINES, handling: HANDLING } = COPY.engineering;

/** The part that the page starts with. */
const FIRST: Part["id"] = "poller";

/** The way from the sources to the page. The script shows the text of one part at a time. */
export const flow = (stages: readonly Stage[]): Html =>
  html`<div class="section-head">
      <h2>${halves(LINES.heading)}</h2>
    </div>
    <ol class="block flow">
      ${stages.map(
        ({ name, parts }, index) =>
          html`<li class="stage">
            <h3><span class="mono" aria-hidden="true">0${index + 1}</span>${name}</h3>
            <ul>
              ${parts.map(box)}
            </ul>
          </li>`,
      )}
    </ol>`;

const box = ({ id, name, note, text, run, link }: Part): Html =>
  html`<li class="box">
    <button
      id="part-${id}"
      type="button"
      aria-controls="about-${id}"
      data-part
      ${id === FIRST && html`data-first`}
      disabled
    >
      <b>${name}</b><span>${note}</span>
    </button>
    ${run && html`<p class="run mono ${run.state && stateClass(run.state)}">${run.state && glyph(run.state)}${figure(run.text)}</p>`}
    ${link && html`<p class="way-on"><a href="${link.href}">${link.name}</a></p>`}
    <div id="about-${id}" class="picked">
      <p class="picked-name" aria-hidden="true"><span>${LINES.selected}</span><b>${name}</b></p>
      <p>${text}</p>
    </div>
  </li>`;

/** The way of a probe to the rules: its line, and the head of its arrow. */
export type ProbeWay = readonly [line: string, head: string];

/** The rules that decide what the board shows, as a drawing and in words. */
export const handling = (rules: EngineeringPage["rules"], probeWay: ProbeWay): Html =>
  html`<div class="section-head">
      <h2>${HANDLING.heading}</h2>
      <a class="key" href="/data">${HANDLING.document}</a>
    </div>
    <div class="block way">${drawing(probeWay)}</div>
    <ol class="block principles">
      ${rules.map(
        ({ title, text }) =>
          html`<li>
            <h3>${title}</h3>
            <p>${line(text)}</p>
          </li>`,
      )}
    </ol>`;

/** Each box of the drawing: its class, its corner and its size. */
const BOXES = [
  ["way-page", 10, 20, 200, 56],
  ["way-probe", 10, 100, 200, 44],
  ["way-rules", 370, 20, 220, 56],
  ["way-board", 750, 20, 200, 56],
  ["unknown", 750, 100, 200, 44],
] as const;

/** Each way between them: its class, its line, the head of its arrow and the place of its name. */
const waysOf = (probeWay: ProbeWay) =>
  [
    ["way-page", "M210 48H362", "M354 42l8 6-8 6", 288, 36],
    ["way-probe", ...probeWay, 288, 142],
    ["way-board", "M590 48H742", "M734 42l8 6-8 6", 668, 36],
    ["unknown", "M480 76V122H750", "", 620, 112],
  ] as const;

const drawing = (probeWay: ProbeWay): Html =>
  html`<svg role="img" aria-label="${HANDLING.diagram.summary}" viewBox="0 0 960 150">
    ${waysOf(probeWay).map(
      ([kind, path, head, x, y], index) =>
        html`<g class="${kind}">
          <path class="dashed" d="${path}" />${head !== "" && html`<path d="${head}" />`}
          <text class="mono" x="${x}" y="${y}">${HANDLING.diagram.ways[index]}</text>
        </g>`,
    )}
    ${BOXES.map(
      ([kind, x, y, width, height], index) =>
        html`<g class="${kind}">
          <rect x="${x}" y="${y}" width="${width}" height="${height}" />
          <text x="${x + width / 2}" y="${y + height / 2 + 6}">
            ${HANDLING.diagram.boxes[index]}
          </text>
        </g>`,
    )}
  </svg>`;
