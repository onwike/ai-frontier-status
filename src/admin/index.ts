import { WorkerEntrypoint } from "cloudflare:workers";
import { document } from "../looks/document.ts";
import { operationsConsole } from "../looks/orbit/console.ts";
import { consolePage } from "../pages/console.ts";
import type { Message } from "../pages/submissions.ts";
import type { Reader } from "../pages/time.ts";
import { readAssets } from "../site/assets.ts";
import { readerOf } from "../site/reader.ts";
import { visitorOf } from "./access.ts";
import type { Hand } from "./audit.ts";
import { CHANGES } from "./changes.ts";
import { readConsole } from "./content.ts";
import type { Env } from "./env.ts";
import { HEADERS } from "./headers.ts";
import { publishSettings } from "./settings.ts";
import { openAll } from "./submissions.ts";

export default {
  async fetch(request, env) {
    const reader = readerOf(request);
    const who = await visitorOf(request, env, reader.now);
    if (who === null) return answer(403);
    const url = new URL(request.url);
    if (request.method !== "GET" && request.method !== "HEAD") {
      return change(request, url, { who, now: reader.now }, env);
    }
    if (url.pathname.startsWith("/assets/")) return asset(url, env);
    return url.pathname === "/" ? page(url, reader, env) : answer(404);
  },
  async scheduled(_, env) {
    // Settings that the public Worker's store has lost come back here.
    await publishSettings(env);
  },
} satisfies ExportedHandler<Env>;

/** What another Worker of the account calls, over a service binding. */
export class Messages extends WorkerEntrypoint<Env> {
  /** The message in each envelope, or null for one that doesn't open. */
  async open(envelopes: readonly string[]): Promise<(Message | null)[]> {
    const sealed = envelopes.map((envelope) => ({ envelope }));
    const opened = await openAll(sealed, this.env.SUBMISSIONS_PRIVATE_KEY);
    return opened.map(({ message }) => message);
  }
}

const answer = (status: number, headers: Record<string, string> = {}): Response =>
  new Response(null, { status, headers: { ...HEADERS, ...headers } });

async function page({ searchParams }: URL, reader: Reader, env: Env): Promise<Response> {
  const before = searchParams.get("before");
  const [data, { console: files }] = await Promise.all([
    readConsole(env, before, reader.now),
    readAssets(env.ASSETS),
  ]);
  if (files === undefined) throw new Error("The build has no files for the console.");
  const isOlder = before !== null;
  if (isOlder && data.submissions?.list.length === 0) {
    return answer(303, { Location: "/#submissions" });
  }
  const shown = consolePage(data, reader, isOlder);
  const text = document(shown, files, { origin: "", path: "" }, operationsConsole(shown, env.SITE));
  return new Response(text, { headers: HEADERS });
}

async function asset({ href }: URL, { ASSETS }: Env): Promise<Response> {
  const file = await ASSETS.fetch(href);
  if (!file.ok) return answer(404);
  const type = file.headers.get("Content-Type") ?? "";
  return new Response(file.body, { headers: { ...HEADERS, "Content-Type": type } });
}

/** Carries out a form and leads back to its part of the page, which its address begins with. */
async function change(request: Request, url: URL, hand: Hand, env: Env): Promise<Response> {
  if (!isFromConsole(request, url)) return answer(403);
  const make = CHANGES[url.pathname];
  if (make === undefined) return answer(404);
  const isMade = await make(await request.formData(), hand, env);
  const [, part = ""] = url.pathname.split("/");
  return isMade ? answer(303, { Location: `/#${part}` }) : answer(400);
}

/** Only a form on a page of the console itself may change something. */
const isFromConsole = ({ method, headers }: Request, { origin }: URL): boolean =>
  method === "POST" &&
  headers.get("Origin") === origin &&
  headers.get("Content-Type")?.split(";")[0] === "application/x-www-form-urlencoded";
