/** Every address that belongs to the contact Worker. */
export const isContact = (pathname: string): boolean => /^\/contact(\/|$)/.test(pathname);

export const isMarkup = ({ headers }: Response): boolean =>
  headers.get("Content-Type")?.startsWith("text/html") ?? false;

/** How long an answer may take: to a message, and to anything else. */
const MESSAGE_MS = 25_000;
const OTHER_MS = 5_000;

/** The contact Worker's answer to a request from a page in this look, or nothing when it has none. */
export async function askContact(
  contact: Fetcher | undefined,
  request: Request,
  look = "",
): Promise<Response | null> {
  const signal = AbortSignal.timeout(request.method === "POST" ? MESSAGE_MS : OTHER_MS);
  const asked = new Request(request, { signal });
  asked.headers.set("Look", look);
  try {
    const answer = await contact?.fetch(asked);
    if (answer !== undefined && answer.status < 500) {
      // Markup goes into a page, so all of it has to be there.
      return isMarkup(answer) ? new Response(await answer.text(), answer) : answer;
    }
    console.error("The contact Worker has no answer.", answer?.status);
  } catch (error) {
    console.error("The contact Worker has no answer.", error);
  }
  return null;
}
