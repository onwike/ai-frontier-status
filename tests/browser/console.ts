import { readD1Migrations } from "@cloudflare/vitest-plugin";
import { vi } from "vitest";
import { getPlatformProxy } from "wrangler";
import { buildAdmin } from "../../tools/build-site.ts";
import { DOOR, makeKey, publishKeys, tokenOf } from "../admin/access.ts";
import { makeSeal, seal, TABLES } from "../admin/envelope.ts";
import { MESSAGE } from "../pages/messages.ts";
import { READER } from "../pages/sample.ts";
import { at, filesIn, serve } from "./server.ts";
import { openPages, type Pages } from "./visit.ts";

/** As much of D1 as the tests need. */
interface Database {
  prepare: (query: string) => Statement;
  batch: (statements: Statement[]) => Promise<unknown>;
}
interface Statement {
  bind: (...values: string[]) => Statement;
  all: () => Promise<{ results: unknown[] }>;
}

export interface Console extends Pages {
  /** Runs a statement in the database behind the console. */
  query: (statement: string, ...values: string[]) => Promise<unknown[]>;
  /** Puts these messages in the place of all others, the newest one first. Null is a request without one. */
  receive: (...messages: (Partial<typeof MESSAGE> | null)[]) => Promise<void>;
}

/** Opens the console in Chrome behind an open door, with a database and a store on this computer. */
export async function openConsole(): Promise<Console> {
  const { env, dispose } = await getPlatformProxy<{ DB: Database; SUBMISSIONS: Database }>({
    configPath: "wrangler.admin.jsonc",
    environment: "preview",
    persist: false,
    remoteBindings: false,
  });
  for (const { queries } of await readD1Migrations("migrations")) {
    await env.DB.batch(queries.map((query) => env.DB.prepare(query)));
  }
  await env.SUBMISSIONS.batch(TABLES.map((table) => env.SUBMISSIONS.prepare(table)));
  const { publicKey, privateKey } = await makeSeal();
  const key = await makeKey("console");
  await publishKeys(key);
  const token = await tokenOf(key);
  // Node has no module of this name, and the console's pages use nothing from it.
  vi.doMock("cloudflare:workers", () => ({ WorkerEntrypoint: Object }));
  // The Worker has types of its own, which don't go together with those of a browser.
  const { default: worker } = (await import(
    new URL("../../src/admin/index.ts", import.meta.url).href
  )) as { default: { fetch: (request: Request, env: unknown) => Promise<Response> } };
  const pages = await openPages(buildAdmin, (folder) => {
    const COLLECTOR = { sendTestAlarm: () => Promise.resolve() };
    const files = { ASSETS: { fetch: filesIn(folder) } };
    const bound = { ...env, ...DOOR, ...files, COLLECTOR, SUBMISSIONS_PRIVATE_KEY: privateKey };
    return serve((request) => {
      request.headers.set("Cf-Access-Jwt-Assertion", token);
      return at(READER.now, () => worker.fetch(request, bound));
    });
  });
  return {
    ...pages,
    async query(statement, ...values) {
      const { results } = await env.DB.prepare(statement)
        .bind(...values)
        .all();
      return results;
    },
    async receive(...messages) {
      const row = (query: string, ...values: string[]) =>
        env.SUBMISSIONS.prepare(query).bind(...values);
      const rows = await Promise.all(
        messages.map(async (message, index) => {
          const id = `m${String(index)}`;
          const time = new Date(READER.now.getTime() - (index + 1) * 60_000).toISOString();
          const request = row(
            "INSERT INTO requests (id, received_at, stand_in, stage) VALUES (?, ?, 'Dave', 'Delivered')",
            id,
            time,
          );
          if (message === null) return [request];
          const envelope = await seal({ ...MESSAGE, ...message }, publicKey);
          return [request, row("INSERT INTO submissions VALUES (?, ?, ?)", id, time, envelope)];
        }),
      );
      const clear = [row("DELETE FROM submissions"), row("DELETE FROM requests")];
      await env.SUBMISSIONS.batch([...clear, ...rows.flat()]);
    },
    async close() {
      await pages.close();
      await dispose();
    },
  };
}
