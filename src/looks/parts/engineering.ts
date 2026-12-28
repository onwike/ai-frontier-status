import type { Alarm } from "../../pages/alarms.ts";
import { COPY } from "../../pages/copy.ts";
import type {
  AccuracyPart,
  EngineeringPage,
  ReliabilityPart,
  Stat,
  Timing,
} from "../../pages/engineering.ts";
import type { Folded } from "../../pages/products.ts";
import { html, type Html } from "../html.ts";
import { halves, hatchOf, stateClass } from "../marks.ts";
import { flow, handling, type ProbeWay } from "./architecture.ts";
import { figure, line, share, stats } from "./figures.ts";
import { release } from "./release.ts";
import { behind, table } from "./table.ts";

const { engineering: LINES, noData } = COPY;

export function engineering(page: EngineeringPage, probeWay: ProbeWay): Html {
  const { reliability, gates, accuracy, stages, rules } = page;
  const sections = [
    reliability && {
      id: "reliability",
      name: LINES.reliability.name,
      content: pollReliability(reliability),
    },
    gates && { id: "gates", name: LINES.gates.name, content: release(gates) },
    { id: "flow", name: LINES.flow.name, content: flow(stages) },
    { id: "handling", name: LINES.handling.name, content: handling(rules, probeWay) },
    accuracy && { id: "accuracy", name: LINES.accuracy.name, content: scores(accuracy) },
    { id: "cost", name: LINES.cost.name, content: spend(page.cost) },
  ].filter((section) => section !== null);
  return html` <section class="page-head tracking" aria-labelledby="engineering">
      <div>
        <p class="kicker">${LINES.name}</p>
        <h1 id="engineering">${halves(LINES.heading)}</h1>
      </div>
      ${page.stats.length > 0 && stats(page.stats)}
    </section>
    <div class="tabs scripted">
      <div role="tablist" aria-label="${LINES.sections}">
        ${sections.map(
          ({ id, name }, index) =>
            html`<button
              id="tab-${id}"
              type="button"
              role="tab"
              aria-selected="${String(index === 0)}"
              aria-controls="${id}"
              ${index === 0 && html`data-first`}
            >
              <span class="mono" aria-hidden="true">0${index + 1}</span>${name}
            </button>`,
        )}
      </div>
    </div>
    ${sections.map(
      ({ id, content }) =>
        html`<div id="${id}" class="section" role="tabpanel" aria-labelledby="tab-${id}">
          ${content}
        </div>`,
    )}`;
}

function pollReliability(part: ReliabilityPart): Html {
  const { reliability: lines } = LINES;
  const { target, timing, budget, policy, freshness, readings, sources, processor, alarms } = part;
  return html`<div class="section-head">
      <h2>${halves(lines.heading)}</h2>
      <p class="mono">${line(target)}</p>
    </div>
    <div class="block">
      <div class="block-head">
        <h3 id="timing">${lines.timing}</h3>
        ${timing && keys}
      </div>
      ${timing ? timingMap(timing) : html`<p>${noData}</p>`}
    </div>
    <div class="blocks">
      <div class="block">
        <h3>${lines.budget}</h3>
        ${budget ? share(budget) : html`<p>${noData}</p>`}
        <p>${line(policy)}</p>
      </div>
      <div class="block">
        <h3>${lines.freshness}</h3>
        ${freshness ? share(freshness) : html`<p>${noData}</p>`}
      </div>
      <div class="block">
        <h3>${lines.readings}</h3>
        ${readings ? share(readings) : html`<p>${noData}</p>`}
      </div>
    </div>
    <div class="block">
      <h3 id="sources">${lines.sources}</h3>
      ${
        sources.length > 0
          ? behind(
              "sources",
              lines.sourceColumns,
              sources.map(({ name, lastRead, longestGap }) => [name, lastRead, figure(longestGap)]),
            )
          : html`<p>${noData}</p>`
      }
    </div>
    <div class="block">
      <div class="block-head">
        <h3>${lines.processor.heading}</h3>
        ${processor && html`<p class="mono">${line(processor.budget)}</p>`}
      </div>
      ${
        processor
          ? table(
              lines.processor.heading,
              lines.processor.columns,
              processor.jobs.map(({ name, time }) => [
                name,
                html`<span class="mono">${figure(time)}</span>`,
              ]),
            )
          : html`<p>${noData}</p>`
      }
    </div>
    <div class="block">
      <h3>${lines.alarms}</h3>
      ${
        alarms?.shown.length ? alarmTable(alarms) : html`<p>${alarms ? lines.noAlarms : noData}</p>`
      }
    </div>`;
}

const alarmTable = ({ shown, rest }: Folded<Alarm>): Html => {
  const { reliability: lines } = LINES;
  const tableOf = (alarms: readonly Alarm[]) =>
    table(
      lines.alarms,
      lines.alarmColumns,
      alarms.map(({ kind, subject, raised, cleared }) => [
        html`${kind}<span class="meta">${subject}</span>`,
        figure(raised),
        cleared,
      ]),
    );
  return html`${tableOf(shown)}
  ${
    rest.length > 0 &&
    html`<details class="rest">
      <summary><span>${COPY.detail.more(rest.length)}</span></summary>
      ${tableOf(rest)}
    </details>`
  }`;
};

/** What can happen to a poll, from the best to the worst, and the state that lends each its colour. */
const OUTCOMES = [
  ["onTime", "Operational"],
  ["late", "Degraded"],
  ["missed", "Down"],
] as const;

const cellsOf = (path: string, state: (typeof OUTCOMES)[number][1]): Html => {
  const pattern = hatchOf(state);
  return html`<path
      class="${stateClass(state)}"
      d="${path}"
    />${pattern !== null && html`<path d="${path}" fill="${pattern}" />`}`;
};

const keys: Html = html`<ul class="keys">
  ${OUTCOMES.map(
    ([outcome, state]) =>
      html`<li>
        <svg width="12" height="12" aria-hidden="true">${cellsOf("M0 0h12v12H0Z", state)}</svg
        >${LINES.reliability.timings[outcome]}
      </li>`,
  )}
</ul>`;

/** A cell for each hour, a day in each column. */
const timingMap = ({ days, cells, dates, summary, rows }: Timing): Html =>
  html`<div class="timing">
      <div class="timing-hours mono" aria-hidden="true">
        ${LINES.reliability.hours.map((hour) => html`<span>${hour}</span>`)}
      </div>
      <svg
        role="img"
        aria-label="${summary}"
        viewBox="0 0 ${days * 10} 240"
        preserveAspectRatio="none"
      >
        ${OUTCOMES.map(([outcome, state]) => {
          const path = cells[outcome]
            .map(({ day, hour }) => `M${String(day * 10)} ${String(hour * 10)}h8.4v8.4h-8.4Z`)
            .join("");
          return path !== "" && cellsOf(path, state);
        })}
      </svg>
      <div class="timing-dates mono" aria-hidden="true">
        ${dates.map((date) => html`<span>${date}</span>`)}
      </div>
    </div>
    ${
      rows.length > 0 &&
      behind(
        "timing",
        [COPY.columns.time, LINES.reliability.timing],
        rows.map(({ time, value }) => [time, figure(value)]),
      )
    }`;

function scores({ stats: all, cascades, unknown }: AccuracyPart): Html {
  const { accuracy: lines } = LINES;
  return html`<div class="section-head">
      <h2>${halves(lines.heading)}</h2>
    </div>
    <div class="block">${stats(all)}</div>
    <div class="block">
      <h3>${lines.cascades}</h3>
      ${
        cascades?.length
          ? table(
              lines.cascades,
              lines.cascadeColumns,
              cascades.map((cells) => cells.map(figure)),
            )
          : html`<p>${cascades ? lines.noCascades : noData}</p>`
      }
    </div>
    <div class="block">
      <div class="block-head">
        <h3 id="unknown">${lines.unknown}</h3>
        ${unknown && html`<p class="mono">${line(unknown.share)}</p>`}
      </div>
      ${
        unknown
          ? unknown.causes.length > 0 &&
            behind(
              "unknown",
              lines.unknownColumns,
              unknown.causes.map((cells) => cells.map(figure)),
            )
          : html`<p>${noData}</p>`
      }
    </div>`;
}

const spend = (all: readonly Stat[]): Html =>
  html`<div class="section-head">
      <h2>${halves(LINES.cost.heading)}</h2>
    </div>
    <div class="block cost">${stats(all)}</div>`;
