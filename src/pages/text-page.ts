/** A page that consists of text in sections. */
export interface TextPage {
  name: string;
  lead: string;
  sections: readonly Section[];
}

export interface Section {
  id: string;
  heading: string;
  text?: readonly string[];
  lists?: readonly (readonly Term[])[];
  rules?: readonly string[];
  /** A sentence about the lists, below them. */
  closing?: string;
}

/** An entry of a list, with a line about it and the addresses behind it. */
export interface Term {
  name: string;
  text?: string;
  /** Links that go by the same name say what each is about. */
  links?: readonly { href: string; name: string; about?: string }[];
}
