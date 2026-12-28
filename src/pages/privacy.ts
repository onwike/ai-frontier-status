import { COPY } from "./copy.ts";
import type { Owner } from "./frame.ts";
import type { TextPage } from "./text-page.ts";

/** Which personal data the site handles, and what a visitor can ask for. */
export function privacyPolicy(owner: Owner): TextPage {
  const { name, lead, operator, sections } = COPY.privacy;
  const names = owner.name === undefined ? [] : [owner.name];
  return {
    name,
    lead,
    sections: [{ ...operator, text: [...names, ...operator.text] }, ...sections],
  };
}
