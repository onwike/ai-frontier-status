import type { Frame, Owner } from "./frame.ts";

/** The page about the board and its owner. What the owner hasn't filled in stays off it. */
export interface AboutPage {
  /** "I’m Jane Doe, and I build and run this board." */
  lead: string;
  links: Frame["links"];
  /** The owner's paragraph */
  me: string;
}

export const aboutPage: (owner: Owner) => AboutPage = () => ({
  lead: "none",
  links: [],
  me: "none",
});
