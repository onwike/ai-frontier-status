import * as entry from "../../src/admin/index.ts";
import { DB, PAGES } from "../collector/database.ts";
import { DOOR } from "./access.ts";

export const HOST = "https://admin.example.com";

const filesOf = (name: string) => ({
  style: `/assets/${name}.css`,
  font: `/assets/${name}.woff2`,
  icon: `/assets/${name}.svg`,
  script: `/assets/${name}.js`,
});
const LIST = { console: filesOf("console"), chart: filesOf("chart"), orbit: filesOf("orbit") };

/** A database without a row. */
const empty = {
  prepare: () => ({ bind: () => ({ all: () => Promise.resolve({ results: [] }) }) }),
} as unknown as D1Database;

/** Everything that the admin is bound to, with files in place of those from the build. */
export const ENV = {
  ...DOOR,
  DB,
  PAGES,
  ASSETS: {
    fetch: (address: string) => {
      if (address.endsWith("/assets.json")) return Promise.resolve(Response.json(LIST));
      const headers = { "Content-Type": "text/css; charset=utf-8", "Cache-Control": "public" };
      const isThere = address.endsWith("/assets/console.css");
      return Promise.resolve(
        isThere ? new Response("body {}", { headers }) : new Response(null, { status: 404 }),
      );
    },
  } as unknown as Fetcher,
  SITE: "https://status.example.com",
  COLLECTOR: { sendTestAlarm: () => Promise.resolve() },
  SUBMISSIONS: empty,
  SUBMISSIONS_PRIVATE_KEY: "",
  RESEND_API_KEY: "",
  CONTACT_TO: "",
};

/** Sends a request to the admin, with a token if there is one. */
export function visit(
  token: string | null,
  path = "/",
  init: RequestInit = {},
  env = ENV,
): Promise<Response> {
  const headers = new Headers(init.headers);
  if (token !== null) headers.set("Cf-Access-Jwt-Assertion", token);
  const request = new Request(`${HOST}${path}`, { ...init, headers });
  return entry.default.fetch(request as never, env);
}

/** Sends a form as the console does, apart from the headers that the test changes. */
export const send = (
  token: string | null,
  path: string,
  fields: Record<string, string>,
  headers: Record<string, string> = {},
  env = ENV,
): Promise<Response> =>
  visit(
    token,
    path,
    {
      method: "POST",
      headers: { Origin: HOST, ...headers },
      body: new URLSearchParams(fields),
    },
    env,
  );
