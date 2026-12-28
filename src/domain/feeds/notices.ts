import { each, parseJson, record, ShapeError, text, time } from "../shape.ts";
import { isEnd, NORMAL, RESOLVED, serviceOf } from "./aws.ts";
import { placesOf } from "./azure.ts";
import { componentsIn } from "./google-cloud.ts";
import { plain, shortened } from "./plain.ts";
import { rssItems, unescaped, type RssItem } from "./rss.ts";
import { componentOf, isOver } from "./spacexsi.ts";

/** What a status page wrote about one of its incidents. Every time is UTC text. */
export interface Notice {
  /** The page's own id for it. */
  id: string;
  title: string;
  startedAt: string;
  endedAt: string | null;
  /** The ids of the components it names. It's empty when the page doesn't say. */
  components: readonly string[];
  /** The updates, the oldest first. */
  steps: readonly Step[];
}

export interface Step {
  at: string;
  text: string;
}

/** The most updates that one incident keeps. */
const MOST_STEPS = 50;

/** A reader for each format in which a status page keeps its incidents. */
export const HISTORY_READERS = {
  aws: readAwsHistory,
  azure: readAzureHistory,
  "google-cloud": readGoogleCloudHistory,
  spacexsi: readSpaceXsiHistory,
  statuspage: readStatuspageHistory,
} satisfies Record<string, (body: string) => Notice[]>;

export type HistoryFormat = keyof typeof HISTORY_READERS;

/**
 * Reads `/api/v2/incidents.json`, which Statuspage defined and incident.io serves too. The updates say
 * when an incident began and ended, since a page can write one up later or resolve it twice. An
 * incident without an impact leaves every component as it is.
 */
function readStatuspageHistory(body: string): Notice[] {
  return each(record(parseJson(body), "The history").incidents, "incidents", (incident, place) => {
    const { id, name, impact, status, components = [], incident_updates } = incident;
    if (text(impact, `${place}.impact`) === "none") return [];
    const updates = each(incident_updates, `${place}.incident_updates`, (update, at) => ({
      phase: update.status,
      at: time(update.display_at ?? update.created_at, `${at}.display_at`),
      text: update.body,
    }));
    // A postmortem follows days after the end.
    const during = inOrder(updates.filter(({ phase }) => phase !== "postmortem"));
    const [first] = during;
    if (first === undefined) return [];
    const over = ["resolved", "postmortem"].includes(text(status, `${place}.status`));
    return [
      {
        id: text(id, `${place}.id`),
        title: line(text(name, `${place}.name`)),
        startedAt: first.at,
        endedAt: over ? (during.at(-1)?.at ?? null) : null,
        components: each(components, `${place}.components`, (one, at) => text(one.id, `${at}.id`)),
        steps: written(during),
      },
    ];
  }).flat();
}

/** Reads Google Cloud's `incidents.json`, which keeps the incidents that are over. */
function readGoogleCloudHistory(body: string): Notice[] {
  return each(parseJson(body), "incidents", (incident, place) => ({
    id: text(incident.id, `${place}.id`),
    title: line(text(incident.external_desc, `${place}.external_desc`)),
    startedAt: time(incident.begin, `${place}.begin`),
    endedAt: incident.end ? time(incident.end, `${place}.end`) : null,
    components: componentsIn(incident, place, [
      "currently_affected_locations",
      "previously_affected_locations",
    ]),
    steps: written(
      inOrder(
        each(incident.updates, `${place}.updates`, (update, at) => ({
          at: time(update.when, `${at}.when`),
          text: update.text,
        })),
      ),
    ),
  }));
}

const UPDATE = /<strong>([^<]+)<\/strong>\s*<\/p>\s*<h3>[^<]*<\/h3>\s*<p>(.*?)<\/p>/gs;

/** Reads the feed of SpaceXSI's status page, in which every component of an incident has its own item. */
function readSpaceXsiHistory(body: string): Notice[] {
  const items = rssItems(body).map((item, index) => {
    const place = `item[${String(index)}]`;
    return {
      id: item.one("guid"),
      title: line(item.one("title").replace(/^\[[^\]]*\] /, "")),
      component: componentOf(item, place),
      over: isOver(item, place),
      updates: updatesOf(item, place),
    };
  });
  return [...Map.groupBy(items, ({ id }) => id).values()].flatMap((group) => {
    const [first] = group;
    const [opening] = first?.updates ?? [];
    if (first === undefined || opening === undefined) return [];
    const { id, title, updates } = first;
    return [
      {
        id,
        title,
        startedAt: opening.at,
        endedAt: group.every(({ over }) => over) ? (updates.at(-1)?.at ?? null) : null,
        components: group.map(({ component }) => component),
        steps: written(updates),
      },
    ];
  });
}

function updatesOf(item: RssItem, place: string): Step[] {
  const updates = [...item.one("description").matchAll(UPDATE)].map(([, at, words = ""]) => ({
    at: time(at, `${place}.description`),
    text: unescaped(words),
  }));
  if (updates.length === 0) throw new ShapeError(`${place}.description holds no update.`);
  return inOrder(updates);
}

/** Reads a feed of AWS Health, in which every update has its own item, up to the resolved one. */
function readAwsHistory(body: string): Notice[] {
  const updates = rssItems(body).map((item, index) => {
    const { id: service, time: at } = serviceOf(item, `item[${String(index)}]`);
    const title = item.one("title");
    return {
      id: item.one("guid"),
      service,
      at: new Date(at).toISOString(),
      title: line(title.replace(/^[^:]*:/, "").replace(RESOLVED, "")),
      over: isEnd(title),
      text: item.one("description").replace(/<[^<>]+>/g, ""),
    };
  });
  const services = Map.groupBy(updates, ({ service }) => service);
  return [...services.values()].flatMap(eventsIn).flatMap((steps) => {
    const [first, last] = [steps[0], steps.at(-1)];
    if (first === undefined || last === undefined) return [];
    return [
      {
        id: first.id,
        title: (steps.findLast(isNamed) ?? last).title,
        startedAt: first.at,
        endedAt: steps.find(({ over }) => over)?.at ?? null,
        components: [first.service],
        steps: written(steps),
      },
    ];
  });
}

/** Reads Azure's feed, which gives each open event its start, and a text without a time. */
function readAzureHistory(body: string): Notice[] {
  return rssItems(body).map((event, index) => {
    const startedAt = time(event.one("pubDate"), `item[${String(index)}].pubDate`);
    return {
      id: startedAt,
      title: line(event.one("title")),
      startedAt,
      endedAt: null,
      components: placesOf(event),
      steps: [],
    };
  });
}

/** Whether an update of AWS says which event it's about. */
const isNamed = ({ title }: { title: string }): boolean => title !== NORMAL;

/** Splits the updates of a service into events. After an end, only another one of that event still belongs to it. */
function eventsIn<U extends { at: string; title: string; over: boolean }>(updates: U[]): U[][] {
  const events: U[][] = [];
  for (const update of inOrder(updates)) {
    const last = events.at(-1)?.at(-1);
    const isRepeated = (end: U) =>
      update.over && (update.title === end.title || ![update, end].every(isNamed));
    if (last && (!last.over || isRepeated(last))) events.at(-1)?.push(update);
    else events.push([update]);
  }
  return events;
}

const inOrder = <U extends { at: string }>(updates: U[]): U[] =>
  updates.toSorted((a, b) => a.at.localeCompare(b.at));

/** A title or an update as it stands on a page. */
const line = (markup: string): string => shortened(plain(markup));

/** The newest updates that say something, as many as one incident keeps. */
const written = (updates: readonly { at: string; text: unknown }[]): Step[] =>
  updates
    .flatMap(({ at, text: words }) => {
      const said = typeof words === "string" ? line(words) : "";
      return said === "" ? [] : [{ at, text: said }];
    })
    .slice(-MOST_STEPS);
