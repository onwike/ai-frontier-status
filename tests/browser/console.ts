import { readD1Migrations } from "@cloudflare/vitest-plugin";
import { getPlatformProxy } from "wrangler";
import { buildAdmin } from "../../tools/build-site.ts";
import { DOOR, makeKey, publishKeys, tokenOf } from "../admin/access.ts";
import { READER } from "../pages/sample.ts";
import { at, filesIn, serve } from "./server.ts";
import { openPages, type Pages } from "./visit.ts";

/** As much of D1 as the tests need. */
interface Database {
  prepare: (statement: string) => { all: () => Promise<{ results: unknown[] }> };
  batch: (statements: unknown[]) => Promise<unknown>;
}

export interface Console extends Pages {
  /** Runs a statement in the database behind the console. */
  query: (statement: string) => Promise<unknown[]>;
}

/** Opens the console in Chrome behind an open door, with a database and a store on this computer. */
export async function openConsole(): Promise<Console> {
  const { env, dispose } = await getPlatformProxy<{ DB: Database }>({
    configPath: "wrangler.admin.jsonc",
    environment: "preview",
    persist: false,
    remoteBindings: false,
  });
  for (const { queries } of await readD1Migrations("migrations")) {
    await env.DB.batch(queries.map((query) => env.DB.prepare(query)));
  }
  const key = await makeKey("console");
  await publishKeys(key);
  const token = await tokenOf(key);
  // The Worker has types of its own, which don't go together with those of a browser.
  const { default: worker } = (await import(
    new URL("../../src/admin/index.ts", import.meta.url).href
  )) as { default: { fetch: (request: Request, env: unknown) => Promise<Response> } };
  const pages = await openPages(buildAdmin, (folder) => {
    const COLLECTOR = { sendTestAlarm: () => Promise.resolve() };
    const bound = { ...env, ...DOOR, COLLECTOR, ASSETS: { fetch: filesIn(folder) } };
    return serve((request) => {
      request.headers.set("Cf-Access-Jwt-Assertion", token);
      return at(READER.now, () => worker.fetch(request, bound));
    });
  });
  return {
    ...pages,
    query: async (statement) => (await env.DB.prepare(statement).all()).results,
    async close() {
      await pages.close();
      await dispose();
    },
  };
}
