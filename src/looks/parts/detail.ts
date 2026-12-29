import type { State } from "../../domain/state.ts";
import { COPY } from "../../pages/copy.ts";
import type { Detail } from "../../pages/detail.ts";
import type { ProductEntry } from "../../pages/products.ts";
import { html, type Html } from "../html.ts";
import { atRisk, glyph, halves, riskGlyph, runsOf, stateClass, stateLine } from "../marks.ts";
import { checks, results, type Area } from "./probe-chart.ts";

const { detail: LINES } = COPY;

type Dependencies = NonNullable<Detail["dependencies"]>;

/** Draws the wires from what the page is about to what it lists beside them. */
export type Diagram = (
  from: Dependencies["from"] & { state: State },
  ends: readonly { code: string; state: State; troubled: boolean }[],
) => Html;

/** What the page about one provider, one product or one platform holds below its head. */
export function sections(page: Detail, diagram: Diagram, area?: Area): Html {
  const { products, components, dependencies } = page;
  const listed = components.shown.length > 0;
  return html` ${products.length > 0 && productList(products)}
    ${(listed || hasChecks(page)) && official(page, area)}
    ${page.probe && results(page.probe.result)}
    <div class="${dependencies && "pair"}">
      ${incidentList(page)} ${dependencies && dependencyList(page.state, dependencies, diagram)}
    </div>`;
}

const hasChecks = ({ probe, requests }: Detail): boolean => probe !== null || requests.length > 0;

const lastPoll = ({ at, ago }: NonNullable<Detail["polled"]>): Html =>
  html` · last poll <span data-ago="${at}">${ago}</span>`;

/** The head of such a page. A look adds the drawing of the last 30 days. */
export const head = (
  { trail, kind, polled, name, description, state, status, risk, change }: Detail,
  month: Html,
  below?: Html,
): Html =>
  html` <section class="page-head detail-head" aria-labelledby="name">
    <div class="detail-head-text">
      <nav aria-label="${LINES.trail}">
        <ol class="trail">
          ${trail.map(
            (page) =>
              html`<li><a href="${page.href}">${page.name}</a></li>
                <li aria-hidden="true">/</li>`,
          )}
          <li><span aria-current="page">${name}</span></li>
        </ol>
      </nav>
      <p class="kicker">${kind}${polled && lastPoll(polled)}</p>
      <h1 id="name">${name}</h1>
      ${description !== "" && html`<p class="lead">${description}</p>`}
      <p class="status">
        <span class="marked ${stateClass(state)}">${glyph(state)} ${status}</span>
      </p>
      ${risk !== "" && html`<p class="risk">${riskGlyph}<span>${risk}</span></p>`}
      ${change !== "" && html`<p class="mono change-line">${change}</p>`} ${below ?? null}
    </div>
    ${month}
  </section>`;

export const siblings = ({ index }: Detail): Html =>
  html`<nav class="sheet siblings" aria-label="${index.name}">
    <ul>
      ${index.entries.map(
        ({ href, code, name, state, current }) =>
          html`<li>
            <a
              class="${stateClass(state)}"
              href="${href}"
              ${current && html`aria-current="${current}"`}
              ><span class="tile mono" aria-hidden="true">${code}</span><span>${name}</span>${glyph(
                state,
              )}<span class="sr-only">, ${state.toLowerCase()}</span></a
            >
          </li>`,
      )}
    </ul>
  </nav>`;

const productList = (products: Detail["products"]): Html =>
  html` <section class="sheet products" aria-labelledby="products">
    <div class="sheet-head"><h2 id="products">${LINES.products}</h2></div>
    <ul>
      ${products.map(
        (product) =>
          html`<li class="product">
            <div>
              <div class="product-name">
                <h3><a class="name" href="${product.href}">${product.name}</a></h3>
                ${stateLine(product.state)} ${product.atRisk && atRisk}
              </div>
              <p class="meta">${product.kind}</p>
              ${product.description !== "" && html`<p class="product-text">${product.description}</p>`}
              ${product.probe !== "" && html`<p class="mono product-probe">${product.probe}</p>`}
            </div>
            ${productLists(product)}
          </li>`,
      )}
    </ul>
  </section>`;

/** The components of a product, and what it depends on. */
function productLists(product: ProductEntry): Html | null {
  const { components } = product;
  const isListed = components.shown.length > 0;
  const dependsOn = needs(product);
  if (!isListed && dependsOn === null) return null;
  return html`<div class="product-lists">
    ${
      isListed &&
      html`<div>
        <h4 class="index">${LINES.components}</h4>
        ${componentLines(components)}
      </div>`
    }
    ${dependsOn}
  </div>`;
}

function needs({ dependsOn, ownInfrastructure }: ProductEntry): Html | null {
  if (dependsOn.length === 0 && !ownInfrastructure) return null;
  return html`<div class="product-needs">
    <h4 class="index">${COPY.dependsOn}</h4>
    ${
      dependsOn.length > 0
        ? html`<ul class="lines">
            ${dependsOn.map(line)}
          </ul>`
        : html`<p class="own">${COPY.ownInfrastructure}</p>`
    }
  </div>`;
}

const line = ({ name, state, href }: { name: string; state: State; href?: string | null }): Html =>
  html`<li>
    ${href ? html`<a href="${href}">${name}</a>` : html`<span>${name}</span>`}${stateLine(state)}
  </li>`;

/** The components, with the ones that take no attention behind a line that counts them. */
function componentLines({ shown, rest }: Detail["components"]): Html {
  const states = runsOf(rest.map(({ state }) => state));
  const [only] = states;
  return html`<ul class="lines">
      ${shown.map(line)}
    </ul>
    ${
      rest.length > 0 &&
      html`<details class="rest">
        <summary>
          <span>${LINES.more(rest.length)}</span>${
            only && states.length === 1 && stateLine(only.value)
          }
        </summary>
        <ul class="lines">
          ${rest.map(line)}
        </ul>
      </details>`
    }`;
}

/** What the status page says, beside what the board's own checks found. */
function official(page: Detail, area?: Area): Html {
  const { name, state, components } = page;
  const listed = components.shown.length > 0 ? components : { shown: [{ name, state }], rest: [] };
  if (!hasChecks(page)) {
    return html` <section class="sheet official" aria-labelledby="official">
      <div class="sheet-head"><h2 id="official">${LINES.official.heading}</h2></div>
      <div class="half">${componentLines(listed)}</div>
    </section>`;
  }
  return html` <section class="sheet official" aria-labelledby="official">
    <div class="sheet-head">
      <h2 id="official">${page.probe ? halves(LINES.both) : LINES.both[0]}</h2>
    </div>
    <div class="halves">
      <div class="half">
        <div class="half-head">
          <h3>${LINES.official.heading}</h3>
          <span class="tag primary">${LINES.official.tag}</span>
        </div>
        ${componentLines(listed)}
      </div>
      ${checks(page, area)}
    </div>
  </section>`;
}

const incidentList = ({ incidents: { shown, rest }, month }: Detail): Html =>
  html` <section class="sheet incidents" aria-labelledby="incidents">
    <div class="sheet-head">
      <div>
        <p class="index">${LINES.incidents.index}</p>
        <h2 id="incidents">${LINES.incidents.heading}</h2>
      </div>
    </div>
    ${shown.length === 0 && html`<p class="nothing">${month.text}</p>`}
    <ol>
      ${shown.map((entry, index) => incident(entry, index === 0))}
    </ol>
    ${
      rest.length > 0 &&
      html`<details class="rest">
        <summary><span>${LINES.more(rest.length)}</span></summary>
        <ol>
          ${rest.map((entry) => incident(entry, false))}
        </ol>
      </details>`
    }
  </section>`;

type Entry = Detail["incidents"]["shown"][number];

const incident = (entry: Entry, isOpen: boolean): Html => {
  const { id, worst, title, who, when, length, notices } = entry;
  const head = html`<span>
    <span class="incident-title">${title}</span>
    <span class="mono meta">${who !== "" && `${who} · `}${when} · ${length}</span>
  </span>`;
  return html`<li class="incident ${stateClass(worst)}" id="${id}">
    ${
      notices.length === 0
        ? html`<p>${head}</p>`
        : html`<details ${isOpen && "open"}>
            <summary>${head}</summary>
            ${notices.map((notice) => updates(notice, notices.length > 1))}
          </details>`
    }
  </li>`;
};

/** The updates of one notice. Its title stands above them when the incident has more than one. */
const updates = ({ title, steps }: Entry["notices"][number], titled: boolean): Html =>
  html` ${titled && html`<h3>${title}</h3>`}
    <ol class="steps">
      ${steps.map(({ time, text }) => html`<li><span class="mono">${time}</span> <span>${text}</span></li>`)}
    </ol>`;

/** The line with the names of the hosts in an element of their own. */
function lineOf({ text, hosts }: Dependencies): Html {
  if (hosts === "") return html`${text}`;
  const [before, after] = text.split(hosts);
  return html`${before}<span>${hosts}</span>${after}`;
}

function dependencyList(own: State, dependencies: Dependencies, diagram: Diagram): Html {
  const { kind, from, entries } = dependencies;
  return html` <section class="sheet dependencies" aria-labelledby="dependencies">
    <div class="sheet-head">
      <div>
        ${kind !== "" && html`<p class="index">${kind}</p>`}
        <h2 id="dependencies">${lineOf(dependencies)}</h2>
      </div>
    </div>
    ${
      entries.length > 0 &&
      html`<div class="needs">
        ${diagram({ ...from, state: own }, entries)}
        <ul>
          ${entries.map(
            ({ name, href, note, state, atRisk: risk }) =>
              html`<li class="${stateClass(state)}">
                <p>
                  ${href ? html`<a class="name" href="${href}">${name}</a>` : html`<span class="name">${name}</span>`}
                  ${note !== "" && html`<span class="meta">${note}</span>`}
                </p>
                <p class="needs-states">${stateLine(state)} ${risk && atRisk}</p>
              </li>`,
          )}
        </ul>
      </div>`
    }
  </section>`;
}
