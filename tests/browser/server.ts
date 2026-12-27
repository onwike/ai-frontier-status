import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname } from "node:path";
import { Readable } from "node:stream";
import type { PageData } from "../../src/pages/data.ts";

const TYPES: Readonly<Record<string, string>> = {
  ".css": "text/css",
  ".js": "text/javascript",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
};

/** What the site reads while a test runs. */
export interface Content {
  data: PageData;
  settings?: unknown;
  /** The time for the Worker, or nothing for the real one. */
  now?: Date;
}

/** Serves the built site from a folder, with the page data that the test chooses. */
export async function serveSite(folder: string, content: Content, port = 0) {
  // The Worker has types of its own, which don't go together with those of a browser.
  const { default: worker } = (await import(
    new URL("../../src/site/index.ts", import.meta.url).href
  )) as { default: { fetch: (request: Request, env: unknown) => Promise<Response> } };
  const asset = async (address: string) => {
    const { pathname } = new URL(address);
    const body = await readFile(`${folder}${pathname}`);
    return new Response(body, { headers: { "Content-Type": TYPES[extname(pathname)] ?? "" } });
  };
  const env = {
    PAGES: {
      get: (key: string) => Promise.resolve(key === "board" ? content.data : content.settings),
    },
    ASSETS: { fetch: asset },
    OWNER: { name: "Jane Doe", about: "I’ve kept services running for ten years." },
    VERSION: { tag: "1a2b3c4", timestamp: "2026-12-17T18:14:00Z" },
  };
  const server = createServer((incoming, outgoing) => {
    void (async () => {
      const address = `http://localhost${incoming.url ?? "/"}`;
      const headers = new Headers(
        Object.entries(incoming.headers).flatMap(([name, value]) =>
          typeof value === "string" ? [[name, value] as [string, string]] : [],
        ),
      );
      const request = new Request(address, { method: incoming.method ?? "GET", headers });
      const response = new URL(address).pathname.startsWith("/assets/")
        ? await asset(address)
        : await at(content.now, () => worker.fetch(request, env));
      outgoing.writeHead(response.status, Object.fromEntries(enforced(response.headers)));
      if (response.body === null) outgoing.end();
      else Readable.fromWeb(response.body as never).pipe(outgoing);
    })().catch((error: unknown) => {
      outgoing.writeHead(500).end(String(error));
    });
  });
  await new Promise<void>((ready) => server.listen(port, "localhost", ready));
  const address = server.address();
  const open = typeof address === "object" && address !== null ? address.port : port;
  return { url: `http://localhost:${String(open)}`, close: () => server.close() };
}

/** The Worker asks for the time before it waits for anything, so its answer belongs to the given one. */
function at<T>(now: Date | undefined, answer: () => T): T {
  if (now === undefined) return answer();
  const { Date: RealDate } = globalThis;
  const time = now.getTime();
  globalThis.Date = class extends RealDate {
    constructor(value: string | number | Date = time) {
      super(value);
    }
    static override now = () => time;
  } as DateConstructor;
  try {
    return answer();
  } finally {
    globalThis.Date = RealDate;
  }
}

/** The security policy counts here already, so that a test finds whatever it would block. */
const enforced = (headers: Headers): [string, string][] =>
  [...headers].map(([name, value]) => [name.replace("-report-only", ""), value]);
