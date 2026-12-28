import type { Owner } from "./frame.ts";
import type { TextPage } from "./text-page.ts";

/** Which personal data the site handles, and what a visitor can ask for. */
export const privacyPolicy = ({ name = "" }: Owner): TextPage => ({ name, lead: "", sections: [] });
