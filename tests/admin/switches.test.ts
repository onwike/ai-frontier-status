import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { PAGES, rows } from "../collector/database.ts";
import { makeKey, NOW, OWNER, publishKeys, tokenOf } from "./access.ts";
import { send, visit } from "./visit.ts";

let token: string;
beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOW * 1000 });
  const key = await makeKey("switches");
  await publishKeys(key);
  token = await tokenOf(key);
});
beforeEach(() => PAGES.put("settings", "{}"));
afterAll(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const audit = () => rows("SELECT who, name, old, new FROM audit ORDER BY id");
/** Whether the page shows a switch as on, and whether it's locked. */
async function shown(name: string): Promise<{ on: string | undefined; locked: boolean }> {
  const page = await (await visit(token)).text();
  const start = `role="switch"\\s+aria-checked="(\\w+)"\\s+aria-labelledby="${name}-name"`;
  const [key = "", on] = new RegExp(`${start}[^>]*>`).exec(page) ?? [];
  return { on, locked: key.includes("disabled") };
}
const isOn = async (name: string) => (await shown(name)).on;

describe("the switch for alarm emails", () => {
  const name = "alarm-emails";

  test("goes off and on again, with a row in the audit each time", async () => {
    expect(await isOn(name)).toBe("true");
    const response = await send(token, `/${name}`, { on: "false" });
    expect([response.status, response.headers.get("Location")]).toEqual([303, `/#${name}`]);
    expect(await isOn(name)).toBe("false");
    expect(await rows("SELECT name, value FROM settings")).toEqual([{ name, value: "false" }]);
    await send(token, `/${name}`, { on: "true" });
    expect(await isOn(name)).toBe("true");
    expect(await audit()).toEqual([
      { who: OWNER, name, old: "true", new: "false" },
      { who: OWNER, name, old: "false", new: "true" },
    ]);
  });

  test("stays as it is without a valid token or a clear word", async () => {
    expect((await send(null, `/${name}`, { on: "false" })).status).toBe(403);
    for (const on of ["", "off", "0"]) {
      expect((await send(token, `/${name}`, { on })).status).toBe(400);
    }
    expect((await send(token, `/${name}`, {})).status).toBe(400);
    expect(await audit()).toEqual([]);
  });

  test("is no concern of the public site", async () => {
    await send(token, `/${name}`, { on: "false" });
    expect(await PAGES.get("settings")).toBe("{}");
  });
});

describe("the switch for real requests", () => {
  const turn = (on: string) => send(token, "/real-requests", { on });

  test("is locked while there's no limit, whatever a form says", async () => {
    for (const on of ["true", "false"]) expect((await turn(on)).status).toBe(400);
    expect(await shown("real-requests")).toEqual({ on: "false", locked: true });
    expect(await audit()).toEqual([]);
  });

  test("opens with a limit, and stays off until somebody turns it on", async () => {
    await send(token, "/monthly-limit", { dollars: "25" });
    expect(await shown("real-requests")).toEqual({ on: "false", locked: false });
    expect((await turn("true")).headers.get("Location")).toBe("/#real-requests");
    expect(await shown("real-requests")).toEqual({ on: "true", locked: false });
    expect(await rows("SELECT name, value FROM settings ORDER BY name")).toEqual([
      { name: "monthly-limit", value: "25" },
      { name: "real-requests", value: "true" },
    ]);
    await turn("false");
    expect(await isOn("real-requests")).toBe("false");
    expect((await audit()).slice(1)).toEqual([
      { who: OWNER, name: "real-requests", old: "false", new: "true" },
      { who: OWNER, name: "real-requests", old: "true", new: "false" },
    ]);
  });

  test("still needs a valid token and a clear word", async () => {
    await send(token, "/monthly-limit", { dollars: "25" });
    expect((await send(null, "/real-requests", { on: "true" })).status).toBe(403);
    expect((await turn("on")).status).toBe(400);
    expect(await isOn("real-requests")).toBe("false");
  });
});
