/** Every address that belongs to the contact Worker. */
export const isContact = (pathname: string): boolean => /^\/contact(\/|$)/.test(pathname);

/** The contact Worker's answer to a request from a page in this look, or nothing when it has none. */
export async function askContact(
  contact: Fetcher | undefined,
  request: Request,
  look = "",
): Promise<Response | null> {
  const asked = new Request(request);
  asked.headers.set("Look", look);
  try {
    const answer = await contact?.fetch(asked);
    if (answer !== undefined && answer.status < 500) return answer;
    console.error("The contact Worker has no answer.", answer?.status);
  } catch (error) {
    console.error("The contact Worker has no answer.", error);
  }
  return null;
}
