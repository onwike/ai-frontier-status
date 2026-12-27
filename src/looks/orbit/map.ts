import { COPY } from "../../pages/copy.ts";
import type { LiveBoard, PlatformRow, ProviderRow } from "../../pages/live-board.ts";
import { html, type Html } from "../html.ts";
import { glyph, stateClass, tenth } from "../marks.ts";
import { panels } from "../parts/board.ts";

const { liveBoard: LINES } = COPY;

/** The drawing is a square around the probe. The stylesheet puts the nodes on the same two rings. */
const MIDDLE = 400;
const PROVIDERS = 318;
const PLATFORMS = 168;

/** The point at a distance from the middle. A turn starts at the top and goes clockwise. */
function at(distance: number, turn: number): string {
  const angle = (turn - 0.25) * 2 * Math.PI;
  const [x, y] = [Math.cos(angle), Math.sin(angle)].map((side) => MIDDLE + distance * side);
  return `${tenth(x ?? 0)} ${tenth(y ?? 0)}`;
}

/** The way from a platform to a provider, round the platforms in between. */
function wirePath(platform: number, provider: number): string {
  const between = ((provider - platform + 1.5) % 1) - 0.5;
  const bend = at(255, platform + between / 2);
  return `M${at(PLATFORMS + 22, platform)}Q${bend} ${at(PROVIDERS - 26, provider)}`;
}

/** The providers around the probe, with the platforms they run on between them. */
export const map = (board: LiveBoard): Html =>
  html` <section class="map" aria-labelledby="map">
    <h2 id="map" class="sr-only">${LINES.map}</h2>
    <div class="map-in">
      <svg class="ticks" viewBox="0 0 800 800" aria-hidden="true">
        <circle cx="400" cy="400" r="335" pathLength="72" />
        <circle class="long-ticks" cx="400" cy="400" r="338" pathLength="12" />
      </svg>
      <span class="ping" aria-hidden="true"></span>
      ${drawing(board)}
      <span class="probe-name mono" aria-hidden="true">${LINES.columns.probe}</span>
      <ul class="nodes" aria-label="${LINES.columns.providers}">
        ${board.providers.map((provider) => node(provider, provider.platforms))}
      </ul>
      <ul class="nodes inner" aria-label="${LINES.platforms.group}">
        ${board.platforms.map((platform) => node(platform, platform.providers))}
      </ul>
    </div>
    <div class="card map-foot">${panels(board, marks)}</div>
  </section>`;

function drawing({ providers, platforms }: LiveBoard): Html {
  const turnOf = (platform: string) =>
    platforms.findIndex(({ id }) => id === platform) / platforms.length;
  const wires = providers
    .flatMap(({ id: from, platforms: used }, index) =>
      used.map(({ id: to, reached }) => ({
        from,
        to,
        reached,
        path: wirePath(turnOf(to), index / providers.length),
      })),
    )
    // Wires that carry trouble lie over the others.
    .toSorted((a, b) => Number(a.reached) - Number(b.reached));
  const probes = providers.flatMap(({ id: from, probe }, index) => {
    if (probe === null) return [];
    const turn = index / providers.length;
    const isLimited = "word" in probe && probe.word === "Restricted";
    return [{ from, isLimited, path: `M${at(40, turn)}L${at(PROVIDERS - 24, turn)}` }];
  });
  return html`<svg class="wires" viewBox="0 0 800 800" aria-hidden="true">
    <circle class="ring far" cx="400" cy="400" r="610" />
    <circle class="ring" cx="400" cy="400" r="470" />
    <circle class="ring" cx="400" cy="400" r="${PROVIDERS}" />
    <circle class="ring dashed" cx="400" cy="400" r="${PLATFORMS}" />
    ${probes.map(({ from, isLimited, path }) => html`<path class="probe ${isLimited && "limited"}" d="${path}" data-from="${from}" />`)}
    ${wires.map(({ from, to, reached, path }) => html`<path class="wire ${reached && "troubled"}" pathLength="1" d="${path}" data-from="${from}" data-to="${to}" />`)}
    ${ringName({ radius: 361, count: providers.length, name: LINES.columns.providers })}
    ${ringName({ radius: 208, count: platforms.length, name: LINES.platforms.column, isInner: true })}
    ${wires.map(({ from, to, reached, path }, index) => packet({ from, to, path, tone: reached ? "troubled" : "", radius: reached ? 3.4 : 2.4, seconds: reached ? 1.7 : 3.6, after: 1.6 + ((index * 0.53) % 3) }))}
    ${probes.map(({ from, isLimited, path }, index) => !isLimited && packet({ from, path, tone: "probing", radius: 2.2, seconds: 5, after: index * 0.62 }))}
    <circle class="centre" cx="400" cy="400" r="34" />
    <circle class="core" cx="400" cy="400" r="4" />
  </svg>`;
}

/** The name of a ring, along the ring and halfway between its first two nodes. */
const ringName = ({
  radius,
  count,
  name,
  isInner = false,
}: {
  radius: number;
  count: number;
  name: string;
  isInner?: boolean;
}): Html =>
  html`<path
      id="ring-${radius}"
      fill="none"
      d="M400 ${400 - radius}A${radius} ${radius} 0 0 1 400 ${400 + radius}"
    /><text class="ring-name mono ${isInner && "inner"}"
      ><textPath
        href="#ring-${radius}"
        startOffset="${tenth(Math.min(100 / count, 50))}%"
        text-anchor="middle"
        >${name}</textPath
      ></text
    >`;

/** A dot that runs along a wire, or from the probe to a provider, over and over. */
function packet(dot: {
  from: string;
  to?: string;
  path: string;
  tone: string;
  radius: number;
  seconds: number;
  after: number;
}): Html {
  const timing = html`begin="${tenth(dot.after)}s" dur="${dot.seconds}s" repeatCount="indefinite"`;
  return html`<circle
    class="packet ${dot.tone}"
    r="${dot.radius}"
    opacity="0"
    data-from="${dot.from}"
    data-to="${dot.to ?? ""}"
    ><animateMotion ${timing} path="${dot.path}" /><animate
      ${timing}
      attributeName="opacity"
      values="0;1;1;0"
      keyTimes="0;0.12;0.88;1"
  /></circle>`;
}

const node = (
  { id, code, name, state, panel }: ProviderRow | PlatformRow,
  links: readonly { id: string }[],
): Html =>
  html`<li
    class="node ${stateClass(state)}"
    data-node="${id}"
    data-links="${links.map((link) => link.id).join(" ")}"
  >
    <button
      class="pick"
      type="button"
      aria-pressed="false"
      aria-label="${panel.hint}"
      data-select="${id}"
    >
      <span class="label">${name}</span>
    </button>
    <span class="dot mono" aria-hidden="true"
      >${code}${state !== "Operational" && html`<span class="badge">${glyph(state)}</span>`}</span
    >
  </li>`;

/** How the wires and the probe look. */
const marks = {
  wire: html`<svg width="18" height="6" aria-hidden="true"><path class="wire" d="M0 3h18" /></svg>`,
  probe: html`<svg width="18" height="6" aria-hidden="true">
    <path class="probe" d="M0 3h18" />
  </svg>`,
};
