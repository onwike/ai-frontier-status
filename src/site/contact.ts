import { withCommon } from "./headers.ts";

/** Every address that belongs to the contact Worker. */
export const isContact = (pathname: string): boolean => /^\/contact(\/|$)/.test(pathname);

export const isMarkup = ({ headers }: Response): boolean =>
  headers.get("Content-Type")?.startsWith("text/html") ?? false;

/** How long an answer may take: to a message, to a look at the requests, and to anything else. */
const MESSAGE_MS = 25_000;
const LOOK_MS = 1_000;
const OTHER_MS = 5_000;

/** The contact Worker's answer to a request from a page in this look, or nothing when it has none. */
export async function askContact(
  contact: Fetcher | undefined,
  request: Request,
  look = "",
  limit = request.method === "POST" ? MESSAGE_MS : OTHER_MS,
): Promise<Response | null> {
  const signal = AbortSignal.timeout(limit);
  const asked = new Request(request, { signal });
  asked.headers.set("Look", look);
  try {
    const answer = await contact?.fetch(asked);
    if (answer !== undefined && answer.status < 500) {
      // Markup goes into a page, so all of it has to be there.
      const body = isMarkup(answer) ? await answer.text() : answer.body;
      return withCommon(new Response(body, answer));
    }
    console.error("The contact Worker has no answer.", answer?.status);
  } catch (error) {
    console.error("The contact Worker has no answer.", error);
  }
  return null;
}

/** Whether the public view of the requests has one to show. An answer that's late counts as none. */
export async function hasRequests(contact: Fetcher | undefined, page: URL): Promise<boolean> {
  if (contact === undefined) return false;
  const view = new Request(new URL("/contact/pipeline", page));
  const answer = await askContact(contact, view, "", LOOK_MS);
  return answer?.ok === true && isMarkup(answer) && (await answer.text()).trim() !== "";
}
