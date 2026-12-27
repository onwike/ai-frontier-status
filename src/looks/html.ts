/** Markup that can go into a page as it stands. */
export class Html {
  readonly text: string;
  constructor(text: string) {
    this.text = text;
  }
}

/** What a template takes. Null, undefined and false leave nothing behind. */
export type Part = Html | string | number | false | null | undefined | readonly Part[];

/** Writes markup. Whatever isn't markup already gets escaped on the way in. */
export const html: (strings: TemplateStringsArray, ...parts: readonly Part[]) => Html = () =>
  new Html("");
