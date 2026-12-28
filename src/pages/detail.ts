import type { Board } from "../domain/board.ts";
import type { Tracked } from "../domain/catalog.ts";
import { isReached } from "../domain/posture.ts";
import { isTrouble, type State } from "../domain/state.ts";
import { COPY } from "./copy.ts";
import { boardAt, componentsAt, type PageData } from "./data.ts";
import { isOf, useLines, usersOf, whereItRuns } from "./dependencies.ts";
import { incidentsOf, type IncidentEntry } from "./incidents.ts";
import { linksOf, type Link } from "./links.ts";
import { monthOf, type Month } from "./month.ts";
import { probeCard, requestFigures, type ProbeCard } from "./probe-card.ts";
import {
  causesOf,
  componentList,
  entriesOf,
  folded,
  productsOf,
  type Entry,
  type Folded,
  type ProductEntry,
} from "./products.ts";
import { listed, providerStatus, riskLine, type Subject } from "./sentences.ts";
import { agoOf, type Reader } from "./time.ts";
import { ageOf, changeText, ownChangeOf } from "./trouble.ts";

const { detail: LINES } = COPY;

/** The page about one provider, one of its products or one platform. */
export interface Detail {
  /** The pages above it, the nearest one last. */
  trail: readonly { href: string; name: string }[];
  /** "Provider", "Platform", or what a product is */
  kind: string;
  polled: { at: string; ago: string } | null;
  name: string;
  /** What a product does and how people use it. Empty on any other page. */
  description: string;
  state: State;
  status: string;
  /** Which products are at risk, and from what. */
  risk: string;
  change: string;
  month: Month;
  /** All providers, or all platforms on the page of one of them. */
  index: { name: string; entries: readonly IndexEntry[] };
  products: readonly ProductEntry[];
  components: Folded<Omit<Entry, "href">>;
  probe: (ProbeCard & { heading: string; product: { name: string; href: string } | null }) | null;
  /** How a provider answered real requests. Empty without any. */
  requests: ProbeCard["figures"];
  incidents: Folded<IncidentEntry>;
  /** What it runs on, or who runs on it. */
  dependencies: {
    kind: string;
    text: string;
    /** The platforms that run it, as the text names them. Empty without any. */
    hosts: string;
    /** The one that the page is about, in the middle of the others. */
    from: { code: string; platform: boolean };
    entries: readonly (Entry & {
      code: string;
      note: string;
      atRisk: boolean;
      /** Whether trouble runs along the wire between the two. */
      troubled: boolean;
    })[];
  } | null;
}

interface IndexEntry {
  href: string;
  code: string;
  name: string;
  state: State;
  /** What `aria-current` says: the page itself, or the provider of the product it's about. */
  current: "page" | "true" | null;
}

type Provider = PageData["catalog"]["providers"][number];

const PROVIDERS = { href: "/providers", name: COPY.providers.name };
const INCIDENTS_SHOWN = 5;

export function providerPage(data: PageData, reader: Reader, id: string): Detail | null {
  const provider = data.catalog.providers.find((one) => one.id === id);
  if (provider === undefined) return null;
  const board = boardAt(data, reader.now);
  const { name, products, drawn } = provider;
  const state = board.providers.get(id) ?? "Unknown";
  const components = componentsAt(data, provider, reader.now);
  const entries = productsOf(data, board, provider, reader);
  const shown = products.find((product) => product.id === drawn);
  const references = products.map((product) => `${id}/${product.id}`);
  const incidents = incidentsOf(
    data,
    products.map((product) => ({ reference: `${id}/${product.id}`, name: product.name })),
    reader,
  );
  return {
    ...headOf(data, reader, { reference: id, name, state, tracked: products, incidents }),
    trail: [PROVIDERS],
    kind: LINES.provider,
    description: "",
    status: providerStatus(state, withAge(components, ageOf(data, products, reader))),
    risk: riskLine(
      entries.filter(({ atRisk }) => atRisk).map((entry) => entry.name),
      causesOf(data, board, references),
    ),
    index: providerIndex(data, board, id, "page"),
    products: entries,
    components: componentList(components),
    probe: shown
      ? {
          ...probeOf(data, board, `${id}/${shown.id}`, shown, reader),
          product: { name: shown.name, href: `/${id}/${shown.id}` },
        }
      : null,
    requests: requestFigures(data, id, reader),
    incidents: folded(incidents, INCIDENTS_SHOWN),
    dependencies: dependenciesOf(data, board, provider, products),
  };
}

export function productPage(
  data: PageData,
  reader: Reader,
  providerId: string,
  id: string,
): Detail | null {
  const provider = data.catalog.providers.find((one) => one.id === providerId);
  const product = provider?.products.find((one) => one.id === id);
  if (provider === undefined || product === undefined) return null;
  const board = boardAt(data, reader.now);
  const reference = `${providerId}/${id}`;
  const { name } = product;
  const incidents = incidentsOf(data, [{ reference, name }], reader);
  const {
    state = "Unknown",
    components = [],
    atRiskFrom = [],
  } = board.products.get(reference) ?? {};
  return {
    ...headOf(data, reader, { reference, name, state, tracked: [product], incidents }),
    trail: [PROVIDERS, { href: `/${providerId}`, name: provider.name }],
    kind: product.kind,
    description: product.description?.text ?? "",
    status: providerStatus(state, withAge(components, ageOf(data, [product], reader))),
    risk: riskLine(atRiskFrom.length > 0 ? [name] : [], causesOf(data, board, [reference])),
    index: providerIndex(data, board, providerId, "true"),
    products: [],
    components: componentList(components),
    probe:
      product.probe === undefined && !product.restricted
        ? null
        : { ...probeOf(data, board, reference, product, reader), product: null },
    requests: [],
    incidents: folded(incidents, INCIDENTS_SHOWN),
    dependencies: dependenciesOf(data, board, provider, [product]),
  };
}

/** Components of one status page, with the age of its latest reading. */
const withAge = (
  components: readonly Omit<Subject, "ageMinutes">[],
  ageMinutes: number | null,
): Subject[] => components.map((component) => ({ ...component, ageMinutes }));

export function platformPage(data: PageData, reader: Reader, id: string): Detail | null {
  const platform = data.catalog.platforms.find((one) => one.id === id);
  if (platform === undefined) return null;
  const board = boardAt(data, reader.now);
  const { name, code, parts } = platform;
  const stateOf = (reference: string): State => board.platforms.get(reference) ?? "Unknown";
  const state = stateOf(id);
  const components = parts.map((part) => ({
    name: part.name,
    state: stateOf(`${id}/${part.id}`),
    ageMinutes: ageOf(data, [part], reader),
  }));
  const users = usersOf(data.catalog, id);
  const incidents = incidentsOf(
    data,
    parts.map((part) => ({ reference: `${id}/${part.id}`, name: part.name })),
    reader,
  );
  return {
    ...headOf(data, reader, { reference: id, name, state, tracked: parts, incidents }),
    trail: [{ href: "/", name: COPY.liveBoard.name }],
    kind: LINES.platform,
    description: "",
    status: providerStatus(state, components),
    risk: "",
    index: {
      name: LINES.platforms,
      entries: data.catalog.platforms.map((one) => ({
        href: `/platforms/${one.id}`,
        code: one.code,
        name: one.name,
        state: stateOf(one.id),
        current: one.id === id ? "page" : null,
      })),
    },
    products: [],
    components: componentList(components),
    probe: null,
    requests: [],
    incidents: folded(incidents, INCIDENTS_SHOWN),
    dependencies: {
      kind: COPY.providers.name,
      text: useLines(users).text,
      hosts: "",
      from: { code, platform: true },
      entries: users.map((provider) => {
        const using = provider.products.filter((product) =>
          linksOf(data.catalog, [product]).some((link) => isOf(link, id)),
        );
        const own = board.providers.get(provider.id) ?? "Unknown";
        const isExposed = using.some((product) =>
          board.products
            .get(`${provider.id}/${product.id}`)
            ?.atRiskFrom.some((cause) => cause.split("/")[0] === id),
        );
        return {
          code: provider.code,
          name: provider.name,
          href: `/${provider.id}`,
          state: own,
          note: listed(using.map((product) => product.name)),
          atRisk: isExposed && own === "Operational",
          troubled: isReached(board.reaches, id, provider.id),
        };
      }),
    },
  };
}

/** What the head of every page says. */
function headOf(
  data: PageData,
  reader: Reader,
  about: {
    reference: string;
    name: string;
    state: State;
    tracked: readonly Tracked[];
    incidents: readonly IncidentEntry[];
  },
): Pick<Detail, "polled" | "name" | "state" | "change" | "month"> {
  const { reference, name, state, tracked, incidents } = about;
  const { polledAt } = data;
  return {
    polled: polledAt === null ? null : { at: polledAt, ago: agoOf(new Date(polledAt), reader) },
    name,
    state,
    // The status gives the age of a stale reading already.
    change:
      state === "Unknown"
        ? ""
        : changeText(data, tracked, state, ownChangeOf(data, reference, state), reader),
    month: monthOf(data, reference, incidents, reader),
  };
}

const providerIndex = (
  { catalog }: PageData,
  board: Board,
  own: string,
  current: "page" | "true",
): Detail["index"] => ({
  name: COPY.providers.name,
  entries: catalog.providers.map(({ id, code, name }) => ({
    href: `/${id}`,
    code,
    name,
    state: board.providers.get(id) ?? "Unknown",
    current: id === own ? current : null,
  })),
});

const probeOf = (
  data: PageData,
  board: Board,
  reference: string,
  { restricted }: Provider["products"][number],
  reader: Reader,
) => ({
  heading: restricted ? COPY.liveBoard.columns.probe : LINES.probe.heading,
  ...probeCard(data, reference, board.products.get(reference)?.probe ?? null, reader),
});

/** What the products run on. Each platform comes with the parts of it that the board reads. */
function dependenciesOf(
  data: PageData,
  board: Board,
  { code }: Provider,
  products: Provider["products"],
): Detail["dependencies"] {
  const links = linksOf(data.catalog, products);
  const platforms = links.filter(({ kind }) => kind === "platform");
  const shown = platforms.length > 0 ? platforms : products.length === 1 ? links : [];
  const text = whereItRuns(products, links);
  if (text === "" && shown.length === 0) return null;
  return {
    kind: text === "" ? "" : LINES.platforms,
    text: text === "" ? `${COPY.dependsOn} ${listed(shown.map(({ name }) => name))}.` : text,
    hosts: listed(platforms.filter(({ purpose }) => purpose === null).map(({ name }) => name)),
    from: { code, platform: false },
    entries: entriesOf(board, shown).map((entry, index) => {
      // The note names a part, and the state is that of the part.
      const state = board.platforms.get(shown[index]?.reference ?? "") ?? entry.state;
      return {
        ...entry,
        state,
        code: codeOf(data, entry.name, shown[index]),
        note: partsOf(data, shown[index]),
        atRisk: false,
        troubled: isTrouble(state),
      };
    }),
  };
}

/** The code of a platform or of a product's provider. Something else goes by its first letters. */
function codeOf({ catalog }: PageData, name: string, link: Link | undefined): string {
  const id = link?.reference?.split("/")[0];
  const known = [...catalog.platforms, ...catalog.providers].find((one) => one.id === id);
  return known?.code ?? name.slice(0, 2).toUpperCase();
}

/** "US East (N. Virginia) and US West (Oregon)" */
function partsOf({ catalog }: PageData, link: Link | undefined): string {
  const [id, part] = link?.reference?.split("/") ?? [];
  const parts = catalog.platforms.find((platform) => platform.id === id)?.parts ?? [];
  return listed(
    parts.filter((one) => part === undefined || one.id === part).map(({ name }) => name),
  );
}
