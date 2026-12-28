import { describe, expect, test } from "vitest";
import { DEFAULTS } from "../../src/domain/settings.ts";
import { operationsConsole } from "../../src/looks/orbit/console.ts";
import { consolePage, type ConsoleData } from "../../src/pages/console.ts";
import { MESSAGE } from "../pages/messages.ts";
import { READER } from "../pages/sample.ts";
import { compact, expectWholeMarkup } from "./markup.ts";
import { count } from "./drawn.ts";

const CHANGED: ConsoleData = {
  settings: { ...DEFAULTS, look: "orbit" },
  lookChange: { at: READER.now.toISOString(), old: "chart", new: "orbit" },
  publicLook: "orbit",
  spent: 4.2,
  testAlarm: { at: READER.now.toISOString(), outcome: "Sent." },
  sent: { alarm: 1, contact: 4, "test alarm": 2 },
  contactBudget: 9,
  pingedAt: READER.now.toISOString(),
  submissions: {
    list: [
      {
        id: "a",
        receivedAt: "2026-12-17T17:58:00.000Z",
        standIn: "Dave",
        stage: "Delivered",
        message: MESSAGE,
      },
    ],
    more: true,
  },
  requests: [{ subject: "Bob", detail: "Stored, one request", at: "2026-12-17T17:12:00.000Z" }],
  diagnostics: {
    sources: [
      {
        subject: "https://status.example.com/feed.json",
        detail: "Refused: HTTP 503",
        at: "2026-12-17T18:20:00.000Z",
      },
    ],
    alarms: [{ subject: "Poller", detail: "Overdue job", at: "2026-12-17T18:25:00.000Z" }],
    summaries: [],
    fallbacks: [{ subject: "Chart", detail: "", at: null }],
    logs: [
      {
        subject: "There is no page data yet.",
        detail: "warning in ai-frontier-status, three times",
        at: "2026-12-17T11:09:46.792Z",
      },
    ],
    realRequests: [
      {
        subject: "OpenAI, gpt-6-luna",
        detail: "640 ms, 52 tokens",
        at: "2026-12-17T18:09:00.000Z",
      },
    ],
  },
};
const drawn = (data = CHANGED, isOlder = false) =>
  compact(operationsConsole(consolePage(data, READER, isOlder), "https://status.example.com").text);

test("the console is whole markup and leads to the public site", () => {
  const page = drawn();
  expectWholeMarkup(page);
  expect(page).toContain('href="https://status.example.com"');
  expect(page).not.toContain('<p class="meta"></p>');
});

describe("the menu", () => {
  const targetsIn = (page: string) =>
    [...page.matchAll(/<li><a href="\/#([\w-]+)">([^<]+)/g)].map(([, id, name]) => [id, name]);
  const sectionsIn = (page: string) =>
    [...page.matchAll(/<section id="([\w-]+)"[^>]*>.*?<h2[^>]*>([^<]+)/g)].map(([, id, name]) => [
      id,
      name,
    ]);

  test("leads to every section, and to nothing else", () => {
    const targets = targetsIn(drawn());
    expect(targets).toEqual(sectionsIn(drawn()));
    expect(targets).toContainEqual(["look", "Site look"]);
  });

  test("leads back to all of them from the older submissions, which stand alone", () => {
    const page = drawn(CHANGED, true);
    expectWholeMarkup(page);
    expect(sectionsIn(page)).toEqual([["submissions", "Contact submissions"]]);
    expect(targetsIn(page)).toEqual(sectionsIn(drawn()));
  });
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

test("nothing stands in for a line that has nothing to say", () => {
  const nothing = { lookChange: null, testAlarm: null, pingedAt: null };
  const page = drawn({
    ...CHANGED,
    ...nothing,
    submissions: { list: [], more: false },
    requests: [],
  });
  expect(count(page, /role="status"><\/p>/g)).toBe(2);
  expect(page).not.toMatch(/Last changed|last ping|Older submissions|Requests without a message/);
  expect(page).toContain("No submissions.");
});

test("the limit is a number in a field of its own, which is empty while none is set", () => {
  const field = (limit: number | null) =>
    /<label for="([\w-]+)">Monthly limit<\/label>.*?<input id="\1" ([^>]*)\/>/.exec(
      drawn({ ...CHANGED, settings: { ...DEFAULTS, "monthly-limit": limit } }),
    )?.[2];
  const kind = 'type="number" name="dollars" min="1" max="1000"';
  expect([field(25), field(null)]).toEqual([
    `${kind} value="25" required`,
    `${kind} value="" required`,
  ]);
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

test("a switch shows a lock while it's locked", () => {
  const locks = (limit: number | null) => {
    const page = drawn({ ...CHANGED, settings: { ...DEFAULTS, "monthly-limit": limit } });
    return Array.from(page.matchAll(/role="switch"[^>]*>(.*?)<\/button>/g), ([, content = ""]) =>
      content.includes("<svg"),
    );
  };
  expect(locks(null)).toEqual([false, true, false]);
  expect(locks(25)).toEqual([false, false, false]);
});

test("the bar shows the part of the day's emails that has gone out", () => {
  const [, all, sent] =
    /<svg class="[^"]*meter[^"]*" viewBox="0 0 (\d+) \d+"[^>]*><rect width="(\d+)"/.exec(drawn()) ??
    [];
  expect([sent, all]).toEqual(["7", "100"]);
});

test("a message goes only with the key behind the first one", () => {
  const [, closed = "", behind = ""] =
    /<details([^>]*)><summary[^>]*>Delete<\/summary>(.*?)<\/details>/.exec(drawn()) ?? [];
  expect(closed).not.toContain("open");
  expect(behind).toMatch(
    /^<form method="post" action="\/submissions\/delete"><input type="hidden" name="id" value="a"\/><button[^>]*>Delete the message from Jordan Lee<\/button><\/form>$/,
  );
  expect(drawn().split("<details")[0]).not.toContain("/submissions/delete");
});
