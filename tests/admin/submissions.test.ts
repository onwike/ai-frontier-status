import { createExecutionContext } from "cloudflare:test";
import { afterAll, afterEach, beforeAll, describe, expect, test, vi } from "vitest";
import * as entry from "../../src/admin/index.ts";
import { rows } from "../collector/database.ts";
import { compact, expectWholeMarkup, wordsOf } from "../looks/markup.ts";
import { MESSAGE, PAYLOADS } from "../pages/messages.ts";
import { makeKey, NOW, OWNER, publishKeys, tokenOf } from "./access.ts";
import { makeSeal, seal } from "./envelope.ts";
import { listen } from "./log.ts";
import { reading, store, submitted } from "./submissions.ts";
import { ENV, send, visit } from "./visit.ts";

let token: string;
beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOW * 1000 });
  const key = await makeKey("submissions");
  await publishKeys(key);
  token = await tokenOf(key);
});
afterEach(() => vi.restoreAllMocks());
afterAll(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

/** The section about the submissions, as the console draws it. */
async function section(env = { ...ENV, ...reading() }, path = "/"): Promise<string> {
  const page = compact(await (await visit(token, path, {}, env)).text());
  return /<section id="submissions".*?<\/section>/.exec(page)?.[0] ?? "";
}
const minutes = (count: number) => new Date(NOW * 1000 - count * 60_000).toISOString();

test("the newest message comes first, with its stand-in and its stage as they're stored", async () => {
  await store(
    {
      id: "old",
      at: minutes(60),
      standIn: "Bob",
      stage: "Any stage",
      content: { ...MESSAGE, subject: "First", company: "" },
    },
    { id: "new", at: minutes(30) },
  );
  expect(wordsOf(await section())).toBe(
    "Contact submissions Platform engineering role Dec 17, 6:01 PM " +
      "From Jordan Lee, jordan[@]example[.]com Company Example Labs Reason A role you’re hiring for " +
      "Stand-in Dave Stage Delivered Hello, Is there a good time to talk this week? " +
      "Reply Delete Delete the message from Jordan Lee " +
      "First Dec 17, 5:31 PM From Jordan Lee, jordan[@]example[.]com Reason A role you’re hiring for " +
      "Stand-in Bob Stage Any stage Hello, Is there a good time to talk this week? " +
      "Reply Delete Delete the message from Jordan Lee",
  );
});

test("another Worker of the account hands in envelopes and gets their messages, in the same order", async () => {
  const { publicKey, privateKey } = await makeSeal();
  const second = { ...MESSAGE, subject: "Second" };
  const [one, two] = [await seal(MESSAGE, publicKey), await seal(second, publicKey)];
  const own = { ...ENV, SUBMISSIONS_PRIVATE_KEY: privateKey };
  const messages = new entry.Messages(createExecutionContext(), own);
  expect(await messages.open([two, "{}", one])).toEqual([second, null, MESSAGE]);
  expect(await messages.open([])).toEqual([]);
});

test("an envelope that can't be opened leaves the others as they are, and the log quiet", async () => {
  const log = listen();
  const whole = JSON.parse(await seal(MESSAGE, (await makeSeal()).publicKey)) as object;
  const damaged = [
    "",
    "{}",
    "null",
    '{"key": 1, "iv": 2, "data": 3}',
    JSON.stringify(whole),
    JSON.stringify({ ...whole, key: "%" }),
  ];
  await store(
    ...damaged.map((envelope, index) => ({
      id: `damaged ${String(index)}`,
      at: minutes(index),
      envelope,
    })),
    { id: "a text", at: minutes(10), content: "x" },
    { id: "a gap", at: minutes(11), content: { ...MESSAGE, email: undefined } },
    { id: "whole", at: minutes(12) },
  );
  const words = wordsOf(await section());
  expect(words.match(/No data Dec 17, \S+ PM Stand-in Dave Stage Delivered Delete/g)).toHaveLength(
    8,
  );
  expect(words).toContain("Platform engineering role");
  expect(log).toEqual([]);
});

test("without the key or the database the rest of the console still stands", async () => {
  const log = listen();
  await store({ id: "a", at: minutes(1) });
  expect(await section({ ...ENV, ...reading(), SUBMISSIONS_PRIVATE_KEY: "" })).toContain("No data");
  expect(log).toEqual(["SUBMISSIONS_PRIVATE_KEY opens no envelope."]);
  const away = {
    prepare: () => {
      throw new Error("The database is away.");
    },
  };
  const env = { ...ENV, ...reading(), SUBMISSIONS: away as unknown as D1Database };
  expect(wordsOf(await section(env))).toBe("Contact submissions No data");
  expect(await (await visit(token, "/", {}, env)).text()).toContain("Email and alerts");
});

test("the list says when it's empty", async () => {
  expect(wordsOf(await section())).toBe("Contact submissions No submissions.");
});

describe("older messages", () => {
  const at = (index: number) => minutes(index + (index % 2));
  const many = (length: number) =>
    Array.from({ length }, (_, index) => ({
      id: `id-${String(index).padStart(3, "0")}`,
      at: at(index),
      envelope: "",
    }));

  test("are on pages of their own", async () => {
    const all = many(101);
    await store(...all);
    const seen: string[] = [];
    let path: string | undefined = "/";
    for (let page = 0; path !== undefined && page < 5; page += 1) {
      const list = await section(undefined, path);
      seen.push(...[...list.matchAll(/id="submission-([\w-]+)"/g)].map(([, id = ""]) => id));
      path = /<a[^>]* href="([^"]+)"[^>]*>Older submissions</.exec(list)?.[1]?.replace(/#.*/, "");
    }
    expect(seen).toHaveLength(101);
    expect(new Set(seen).size).toBe(101);
    const times = seen.map((id) => all.find((one) => one.id === id)?.at ?? "");
    expect(times).toEqual(times.toSorted().toReversed());
  });

  test("have no other part of the console beside them", async () => {
    await store(...many(2));
    const page = async (path: string) => {
      const text = await (await visit(token, path, {}, { ...ENV, ...reading() })).text();
      return [...text.matchAll(/<section id="([\w-]+)"/g)].map(([, id]) => id);
    };
    expect(await page("/")).toHaveLength(5);
    expect(await page("/?before=id-000")).toEqual(["submissions"]);
  });

  test.each(["id-001", "nowhere", ""])(
    "that aren't there lead to the first page, asked for with %j",
    async (id) => {
      await store(...many(2));
      const response = await visit(token, `/?before=${id}`, {}, { ...ENV, ...reading() });
      expect([response.status, response.headers.get("Location")]).toEqual([303, "/#submissions"]);
    },
  );

  test("say so when nobody can read them", async () => {
    vi.spyOn(console, "error").mockReturnValue();
    const list = await section(
      { ...ENV, SUBMISSIONS: null as unknown as D1Database },
      "/?before=a",
    );
    expect(wordsOf(list)).toBe("Contact submissions No data");
  });
});

describe("the requests without a message", () => {
  const TABLE = "Requests without a message Time ";

  test("stand below the messages, the newest first, with every column as it's stored", async () => {
    await store(
      { id: "a", at: minutes(3), content: null, standIn: "Bob", stage: "Any stage", count: 2 },
      { id: "b", at: minutes(2), content: null, note: "any note" },
      { id: "c", at: minutes(2), content: null, standIn: "Amber" },
      { id: "d", at: minutes(1) },
    );
    const [messages, requests] = wordsOf(await section()).split(TABLE);
    expect(messages).toMatch(/^Contact submissions Platform engineering role .* Jordan Lee $/);
    expect(requests).toBe(
      "Amber Delivered, one request Dec 17, 6:29 PM " +
        "Dave Delivered, one request, any note Dec 17, 6:29 PM " +
        "Bob Any stage, two requests Dec 17, 6:28 PM",
    );
  });

  test("get a line for each message that is deleted", async () => {
    await store({ id: "a", at: minutes(1) });
    await send(token, "/submissions/delete", { id: "a" }, {}, { ...ENV, ...reading() });
    expect(wordsOf(await section())).toBe(
      `Contact submissions No submissions. ${TABLE}Dave Delivered, one request Dec 17, 6:30 PM`,
    );
  });

  test("have lines for the newest 50", async () => {
    const names = Array.from({ length: 51 }, (_, index) => `Name ${String(index)}`);
    await store(
      ...names.map((standIn, index) => ({
        id: standIn,
        at: minutes(index),
        content: null,
        standIn,
      })),
    );
    expect(wordsOf(await section()).match(/Name \d+/g)).toEqual(names.slice(0, 50));
  });

  test("are beside the newest messages alone", async () => {
    await store(
      { id: "a", at: minutes(3) },
      { id: "b", at: minutes(2) },
      { id: "c", at: minutes(1), content: null },
    );
    const older = wordsOf(await section(undefined, "/?before=b"));
    expect(older).toContain("Platform engineering role");
    expect(older).not.toContain(TABLE);
  });

  test("leave the messages as they are when nobody can read them, and the log says why", async () => {
    const log = listen();
    await store({ id: "a", at: minutes(1) }, { id: "b", at: minutes(2), content: null });
    await submitted("DROP VIEW console_requests");
    const words = wordsOf(await section());
    expect(words).toContain("Platform engineering role");
    expect(words).not.toContain(TABLE);
    expect(log).toEqual([
      expect.stringMatching(/^The requests without a message can't be read\. .*console_requests/),
    ]);
  });

  test("stay text", async () => {
    const text = '<b onclick="hit()">Any\u202e text\u2066</b>';
    await store({ id: "a", at: minutes(1), content: null, standIn: text, stage: text, note: text });
    const plain = '<b onclick="hit()">Any text</b>';
    expect(wordsOf(await section())).toBe(
      `Contact submissions No submissions. ${TABLE}` +
        `${plain} ${plain}, one request, ${plain} Dec 17, 6:30 PM`,
    );
  });
});

describe("a message goes for good", () => {
  const remove = (who: string | null, fields: Record<string, string>, env = ENV) =>
    send(who, "/submissions/delete", fields, {}, { ...env, ...reading() });

  test("and its line in the pipeline stays", async () => {
    await store({ id: "a", at: minutes(2) }, { id: "b", at: minutes(1) });
    const response = await remove(token, { id: "a" });
    expect([response.status, response.headers.get("Location")]).toEqual([303, "/#submissions"]);
    expect(await submitted("SELECT id FROM submissions")).toEqual([{ id: "b" }]);
    expect(await submitted("SELECT id, stage FROM requests")).toEqual([
      { id: "a", stage: "Delivered" },
      { id: "b", stage: "Delivered" },
    ]);
    expect(await rows("SELECT who, name, old, new FROM audit")).toEqual([
      { who: OWNER, name: "submission", old: '"a"', new: "null" },
    ]);
  });

  test("only once the audit has it", async () => {
    await store({ id: "a", at: minutes(1) });
    const prepare = () => {
      throw new Error("The database is away.");
    };
    const away = { ...ENV, DB: { prepare } as unknown as D1Database };
    await expect(remove(token, { id: "a" }, away)).rejects.toThrow("is away");
    expect(await submitted("SELECT id FROM submissions")).toEqual([{ id: "a" }]);
    await remove(token, { id: "a" });
    expect(await submitted("SELECT id FROM submissions")).toEqual([]);
    expect(await rows("SELECT name, old FROM audit")).toEqual([{ name: "submission", old: '"a"' }]);
  });

  test("only for somebody with a valid token, and only by its id", async () => {
    await store({ id: "a", at: minutes(1) });
    expect((await remove(null, { id: "a" })).status).toBe(403);
    expect((await remove(token, {})).status).toBe(400);
    expect((await remove(token, { id: "b" })).status).toBe(303);
    expect(await submitted("SELECT id FROM submissions")).toEqual([{ id: "a" }]);
    expect(await rows("SELECT name FROM audit")).toEqual([]);
  });
});

describe("whatever a visitor writes stays text", () => {
  /** The tags of the markup with the names of their attributes, but no words. */
  const structure = (markup: string) =>
    [...markup.matchAll(/<\/?[a-z][^>]*>/gi)]
      .map(([tag]) => tag.replace(/="[^"]*"/g, "="))
      .join("");

  test.each(Object.keys(MESSAGE))("in the field %s", async (field) => {
    await store({ id: "a", at: minutes(1) });
    // A message without a plain address has no key for a reply.
    const plain = structure(await section()).replace(/<a class= href= aria-label=><\/a>/, "");
    await submitted("DELETE FROM submissions");
    await submitted("DELETE FROM requests");
    await store(
      ...PAYLOADS.map((payload, index) => ({
        id: `p${String(index)}`,
        at: minutes(index),
        content: { ...MESSAGE, [field]: payload },
      })),
    );
    const list = await section();
    expectWholeMarkup(list);
    const items = list.match(/<li id=.*?<\/li>/g) ?? [];
    expect(items).toHaveLength(PAYLOADS.length);
    const [item] = plain.match(/<li id=.*?<\/li>/g) ?? [];
    for (const one of items) {
      expect(structure(one).replace(/<a class= href= aria-label=><\/a>/, "")).toBe(item);
    }
    expect(wordsOf(list)).not.toMatch(/[a-z]\.com|[a-z]@[a-z]|:\/\/|555-0100/);
  });
});
