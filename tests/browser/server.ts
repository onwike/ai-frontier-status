import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname } from "node:path";
import { Readable } from "node:stream";
import { buffer } from "node:stream/consumers";
import { constants, createBrotliCompress } from "node:zlib";
import type { PageData } from "../../src/pages/data.ts";
import type { BuildReport, EngineeringData } from "../../src/pages/engineering-data.ts";
import type { SpendingData } from "../../src/pages/spending-data.ts";
import { READER } from "../pages/sample.ts";

const TYPES: Readonly<Record<string, string>> = {
  ".css": "text/css",
  ".js": "text/javascript",
  ".json": "application/json",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
};

/** Cloudflare compresses text on its way to the browser, quickly rather than as much as it can. */
const LIKE_CLOUDFLARE = { params: { [constants.BROTLI_PARAM_QUALITY]: 4 } };
const packs = (sent: Headers, asked: Headers): boolean =>
  /text|javascript|json|svg/.test(sent.get("content-type") ?? "") &&
  (asked.get("accept-encoding") ?? "").includes("br");

/** What the site reads while a test runs. */
export interface Content {
  data: PageData;
  /** What the board has recorded about itself. */
  records?: EngineeringData;
  /** What CI found out about the build. */
  build?: BuildReport;
  /** What the board's AI calls cost. */
  spending?: SpendingData;
  settings?: unknown;
  /** Answers in place of the contact Worker. */
  contact?: (request: Request) => Response;
  /** The time for the Worker, or nothing for the real one. */
  now?: Date;
  /** Changes an answer on its way out. Without it, the server enforces the security policy. */
  change?: (answer: Response, path: string) => Response | Promise<Response>;
}

/** A server on this computer. */
export interface Server {
  url: string;
  close: () => void;
}

/** Reads the files that a build wrote into a folder. */
export const filesIn = (folder: string) => async (address: string) => {
  const { pathname } = new URL(address);
  const body = await readFile(`${folder}${pathname}`);
  return new Response(body, { headers: { "Content-Type": TYPES[extname(pathname)] ?? "" } });
};

/** Serves the built site from a folder, with the page data that the test chooses. */
export async function serveSite(folder: string, content: Content, port = 0): Promise<Server> {
  // The Worker has types of its own, which don't go together with those of a browser.
  const { default: worker } = (await import(
    new URL("../../src/site/index.ts", import.meta.url).href
  )) as {
    default: { fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> };
  };
  const ctx = { waitUntil: () => undefined };
  const files = filesIn(folder);
  const asset = async (address: string) => {
    if (new URL(address).pathname !== "/build.json") return files(address);
    return content.build ? Response.json(content.build) : new Response(null, { status: 404 });
  };
  const env = {
    PAGES: {
      get: (key: string) =>
        Promise.resolve(
          {
            board: content.data,
            engineering: content.records,
            spending: content.spending,
            settings: content.settings,
          }[key] ?? null,
        ),
    },
    ASSETS: { fetch: asset },
    ORIGIN: "",
    ROBOTS: "all",
    get CONTACT() {
      return content.contact && { fetch: content.contact };
    },
    OWNER: JSON.stringify({
      name: "Jane Doe",
      about: "I’ve kept services running for ten years.",
    }),
    VERSION: { tag: "1a2b3c4", timestamp: "2026-12-17T18:14:00Z" },
  };
  const site = await serve(async (request) => {
    const { pathname } = new URL(request.url);
    const answer = pathname.startsWith("/assets/")
      ? await asset(request.url)
      : await at(content.now, () => worker.fetch(request, env, ctx));
    return (content.change ?? enforced)(answer, pathname);
  }, port);
  env.ORIGIN = site.url;
  return site;
}

/** Answers every request of a browser with what the function makes of it. */
export async function serve(
  answer: (request: Request) => Promise<Response>,
  port = 0,
): Promise<Server> {
  const server = createServer((incoming, outgoing) => {
    void (async () => {
      const address = `http://${incoming.headers.host ?? "localhost"}${incoming.url ?? "/"}`;
      const headers = new Headers(
        Object.entries(incoming.headers).flatMap(([name, value]) =>
          typeof value === "string" ? [[name, value] as [string, string]] : [],
        ),
      );
      const { method = "GET" } = incoming;
      const form = method === "POST" ? await buffer(incoming) : null;
      const request = new Request(address, { method, headers, body: form });
      // Cloudflare names the time zone that belongs to the reader's address.
      Object.defineProperty(request, "cf", { value: { timezone: READER.zone } });
      const response = await answer(request);
      const sent = Object.fromEntries(response.headers);
      if (response.body === null) {
        outgoing.writeHead(response.status, sent).end();
        return;
      }
      const body = Readable.fromWeb(response.body as never);
      if (packs(response.headers, headers)) {
        outgoing.writeHead(response.status, { ...sent, "Content-Encoding": "br" });
        body.pipe(createBrotliCompress(LIKE_CLOUDFLARE)).pipe(outgoing);
      } else {
        outgoing.writeHead(response.status, sent);
        body.pipe(outgoing);
      }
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
export function at<T>(now: Date | undefined, answer: () => T): T {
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
const enforced = ({ body, status, headers }: Response): Response =>
  new Response(body, {
    status,
    headers: Array.from(headers, ([name, value]): [string, string] => [
      name.replace("-report-only", ""),
      value,
    ]),
  });
