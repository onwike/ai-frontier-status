import { expect, test } from "vitest";
import { DEFAULTS } from "../../src/domain/settings.ts";
import { operationsConsole } from "../../src/looks/orbit/console.ts";
import { consolePage, type ConsoleData } from "../../src/pages/console.ts";
import { READER } from "../pages/sample.ts";
import { compact, expectWholeMarkup, wordsOf } from "./markup.ts";
import { count } from "./drawn.ts";

const CHANGED: ConsoleData = {
  settings: { ...DEFAULTS, look: "orbit" },
  lookChange: { at: READER.now.toISOString(), old: "chart", new: "orbit" },
};
const drawn = (data = CHANGED) =>
  compact(operationsConsole(consolePage(data, READER), "https://status.example.com").text);

test("the console is whole markup with the approved lines", () => {
  const page = drawn();
  expectWholeMarkup(page);
  const words = wordsOf(page);
  for (const line of [
    "Operations console Behind Cloudflare Access Public site",
    "Site look Sets the look of every public page. Chart Orbit",
    "Orbit is on, and visitors will see it in about two minutes. Last changed Dec 17 at 1:31 PM, from Chart to Orbit.",
    "Spending Spending switches AI summaries Workers AI writes the status summary for the board and for each provider.",
    "Real-request probes Sends one minimal real request to each provider. Off until the Cost Center kill-switches pass and the owner turns it on.",
    "Alarm emails Emails the site owner one daily digest when a source goes missing, the data goes stale or the poller misses a run.",
  ]) {
    expect(words).toContain(line);
  }
  expect(page).toContain('href="https://status.example.com"');
});

test("the menu leads to every section, and to nothing else", () => {
  const page = drawn();
  const targets = [...page.matchAll(/<li><a href="#([\w-]+)">([^<]+)/g)].map(([, id, name]) => [
    id,
    name,
  ]);
  const sections = [...page.matchAll(/<section id="([\w-]+)"[^>]*>.*?<h2[^>]*>([^<]+)/g)];
  expect(targets).toEqual(sections.map(([, id, name]) => [id, name]));
  expect(targets).toContainEqual(["look", "Site look"]);
});

test("the heading names the group of looks, and the line below describes it", () => {
  const page = drawn();
  const [, name = "", line = ""] =
    /role="radiogroup" aria-labelledby="([\w-]+)" aria-describedby="([\w-]+)"/.exec(page) ?? [];
  expect(page).toMatch(new RegExp(`<h2 id="${name}"[^>]*>Site look<`));
  expect(page).toMatch(
    new RegExp(`<p[^>]* id="${line}"[^>]*>Sets the look of every public page\\.<`),
  );
});

test("each look has a picture of its own, which a screen reader skips", () => {
  const pictures = [
    ...drawn().matchAll(/<label[^>]*><svg[^>]*aria-hidden="true"[^>]*>(.*?)<\/svg>/g),
  ];
  expect(pictures).toHaveLength(2);
  expect(new Set(pictures.map(([, picture]) => picture)).size).toBe(2);
  expect(pictures.map(([, picture]) => picture).join("")).not.toMatch(/<text|<title/);
});

test("before the first change nothing stands in for the two lines", () => {
  const page = drawn({ ...CHANGED, lookChange: null });
  expect(count(page, /role="status"><\/p>/g)).toBe(1);
  expect(page).not.toContain("Last changed");
});

test("a switch says what it is, whether it's on, and what a click on it asks for", () => {
  const page = drawn({ ...CHANGED, settings: { ...DEFAULTS, "alarm-emails": false } });
  const forms = [...page.matchAll(/<form method="post" action="\/([\w-]+)"[^>]*>(.*?)<\/form>/g)];
  const switches = forms.flatMap(([, address = "", form = ""]) => {
    if (!form.includes('role="switch"')) return [];
    const [, name = "", line = ""] =
      /aria-labelledby="([\w-]+)" aria-describedby="([\w-]+)"/.exec(form) ?? [];
    expect(page).toMatch(new RegExp(`<p id="${name}"[^>]*>[^<]+<`));
    expect(page).toMatch(new RegExp(`<p id="${line}"[^>]*>[^<]+<`));
    const isOn = /aria-checked="(\w+)"/.exec(form)?.[1];
    const asksFor = /name="on" value="(\w+)"/.exec(form)?.[1];
    return [[address, isOn, asksFor, form.includes(" disabled")]];
  });
  expect(switches).toEqual([
    ["summaries", "true", "false", false],
    ["real-requests", "false", "true", true],
    ["alarm-emails", "false", "true", false],
  ]);
});
