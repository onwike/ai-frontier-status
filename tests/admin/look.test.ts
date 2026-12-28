import {
  createExecutionContext,
  createScheduledController,
  waitOnExecutionContext,
} from "cloudflare:test";
import { afterEach, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import entry from "../../src/admin/index.ts";
import site from "../../src/site/index.ts";
import { DB, PAGES, rows } from "../collector/database.ts";
import { wordsOf } from "../looks/markup.ts";
import { HOST, ENV, send, visit } from "./visit.ts";
import { makeKey, NOW, OWNER, publishKeys, tokenOf } from "./access.ts";

let token: string;
beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOW * 1000 });
  const key = await makeKey("look");
  await publishKeys(key);
  token = await tokenOf(key);
});
beforeEach(() => {
  vi.setSystemTime(NOW * 1000);
  vi.spyOn(console, "warn").mockReturnValue();
});
afterEach(() => {
  vi.restoreAllMocks();
});

const choose = (look: string) => send(token, "/look", { look });
const audit = () => rows("SELECT at, who, name, old, new FROM audit ORDER BY id");
/** What the console says about the look, without the names of the two choices. */
const read = async () => wordsOf(await (await visit(token)).text());
/** The look that a visitor of the public site gets. */
async function publicLook(): Promise<string | undefined> {
  const ORIGIN = "https://status.example.com";
  const env = { PAGES, ASSETS: ENV.ASSETS, ORIGIN, ROBOTS: "all" };
  const ctx = createExecutionContext();
  const response = await site.fetch(new Request(`${ORIGIN}/`) as never, env, ctx);
  await waitOnExecutionContext(ctx);
  return /stylesheet" href="\/assets\/(\w+)\.css/.exec(await response.text())?.[1];
}
const AT = "2026-12-17T18:31:00.000Z";
const TO_ORBIT = { at: AT, who: OWNER, name: "look", old: '"chart"', new: '"orbit"' };

test("a look that somebody chooses is on, for visitors too, and leaves one row in the audit", async () => {
  expect(await publicLook()).toBe("chart");
  const response = await choose("orbit");
  expect([response.status, response.headers.get("Location")]).toEqual([303, "/#look"]);
  expect(await rows("SELECT * FROM settings")).toEqual([
    { name: "look", value: '"orbit"', changed_at: AT },
  ]);
  expect(await audit()).toEqual([TO_ORBIT]);
  expect(await publicLook()).toBe("orbit");
});

test("the console confirms a change for two minutes, and names the last one from then on", async () => {
  const lines = async () => [
    /\w+ is on, and visitors will see it in about two minutes\./.exec(await read())?.[0],
    /Last changed [^.]+\./.exec(await read())?.[0],
  ];
  expect(await lines()).toEqual([undefined, undefined]);
  await choose("orbit");
  const last = "Last changed Dec 17 at 6:31 PM, from Chart to Orbit.";
  expect(await lines()).toEqual([
    "Orbit is on, and visitors will see it in about two minutes.",
    last,
  ]);
  vi.setSystemTime((NOW + 120) * 1000);
  expect(await lines()).toEqual([undefined, last]);
  await choose("chart");
  expect(await lines()).toEqual([
    "Chart is on, and visitors will see it in about two minutes.",
    "Last changed Dec 17 at 6:33 PM, from Orbit to Chart.",
  ]);
});

test("the console confirms a look once the public site's store has it", async () => {
  const line = "Orbit is on, and visitors will see it in about two minutes.";
  const put = vi.spyOn(PAGES, "put").mockRejectedValue(new Error("KV PUT failed: 500"));
  await expect(choose("orbit")).rejects.toThrow("KV PUT failed: 500");
  expect(await read()).toContain("Last changed Dec 17 at 6:31 PM, from Chart to Orbit.");
  expect(await read()).not.toContain(line);
  put.mockRestore();
  await choose("orbit");
  expect(await read()).toContain(line);
});

test("the public site's store gets the look alone", async () => {
  await send(token, "/summaries", { on: "false" });
  await choose("orbit");
  expect(await PAGES.get("settings")).toBe('{"look":"orbit"}');
});

test("the look that is on already leaves no row, and reaches the visitors all the same", async () => {
  await choose("chart");
  expect(await audit()).toEqual([]);
  await choose("orbit");
  await PAGES.delete("settings");
  vi.setSystemTime((NOW + 60) * 1000);
  await choose("orbit");
  expect(await audit()).toEqual([TO_ORBIT]);
  expect(await rows("SELECT changed_at FROM settings")).toEqual([{ changed_at: AT }]);
  expect(await publicLook()).toBe("orbit");
});

test("a second change within a second waits its turn, because KV takes one write a second", async () => {
  await choose("orbit");
  vi.spyOn(PAGES, "put").mockRejectedValueOnce(new Error("KV PUT failed: 429 Too Many Requests"));
  expect((await choose("chart")).status).toBe(303);
  expect(await publicLook()).toBe("chart");
});

test("the hourly job brings back what the public site has lost, even when its email fails", async () => {
  await choose("orbit");
  await PAGES.delete("settings");
  const away = {
    prepare: () => {
      throw new Error("The database is away.");
    },
  };
  const env = { ...ENV, SUBMISSIONS: away as unknown as D1Database };
  await expect(entry.scheduled(createScheduledController(), env)).rejects.toThrow("is away");
  expect(await publicLook()).toBe("orbit");
});

describe("nothing changes", () => {
  afterEach(async () => {
    expect(await audit()).toEqual([]);
    expect(await rows("SELECT * FROM settings")).toEqual([]);
    expect(await PAGES.get("settings")).toBeNull();
  });

  test("while the database takes only a part of it", async () => {
    await rows(
      `CREATE TRIGGER stuck BEFORE INSERT ON settings
       BEGIN SELECT RAISE(ABORT, 'The database is stuck.'); END`,
    );
    await expect(choose("orbit")).rejects.toThrow("stuck");
  });

  test("without a valid token", async () => {
    const [head = "", body = ""] = token.split(".");
    for (const invalid of [null, "", `${head}.${body}.`]) {
      expect((await send(invalid, "/look", { look: "orbit" })).status).toBe(403);
    }
    vi.setSystemTime((NOW + 3_600) * 1000);
    expect((await choose("orbit")).status).toBe(403);
  });

  test.each([
    ["another page", { Origin: "https://other.example.com" }],
    ["the same host without encryption", { Origin: HOST.replace("https", "http") }],
    ["another port", { Origin: `${HOST}:8443` }],
    ["a page that hides its origin", { Origin: "null" }],
    ["a text", { "Content-Type": "text/plain" }],
    ["a form with files", { "Content-Type": "multipart/form-data; boundary=x" }],
    ["JSON", { "Content-Type": "application/json" }],
  ])("for %s", async (_, headers) => {
    expect((await send(token, "/look", { look: "orbit" }, headers)).status).toBe(403);
  });

  test("for a request that names no page", async () => {
    const body = new URLSearchParams({ look: "orbit" });
    expect((await visit(token, "/look", { method: "POST", body })).status).toBe(403);
  });

  test("with another method", async () => {
    expect((await visit(token, "/look?look=orbit")).status).toBe(404);
    for (const method of ["PUT", "PATCH", "DELETE"]) {
      const init = {
        method,
        headers: { Origin: HOST },
        body: new URLSearchParams({ look: "orbit" }),
      };
      expect((await visit(token, "/look", init)).status).toBe(403);
    }
  });

  test.each(["", "Orbit", "constructor", "chart "])("for a look by the name %j", async (look) => {
    expect((await choose(look)).status).toBe(400);
  });

  test("for a form without a look, or for an address that changes nothing", async () => {
    expect((await send(token, "/look", {})).status).toBe(400);
    expect((await send(token, "/", { look: "orbit" })).status).toBe(404);
  });
});

test("the console shows the look that is on, whatever its public copy says", async () => {
  const chosen = async () =>
    /<input[^>]*value="(\w+)"[^>]*checked/.exec(await (await visit(token)).text())?.[1];
  expect(await chosen()).toBe("chart");
  await DB.prepare("INSERT INTO settings VALUES ('look', '\"orbit\"', ?)").bind(AT).run();
  expect(await chosen()).toBe("orbit");
});

test("the change of another setting says nothing about the look", async () => {
  await DB.prepare("INSERT INTO audit (at, who, name, old, new) VALUES (?, ?, 'other', '1', '2')")
    .bind(AT, OWNER)
    .run();
  expect(await read()).not.toContain("Last changed");
});
