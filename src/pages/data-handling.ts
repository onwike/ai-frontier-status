import type { Catalog } from "../domain/catalog.ts";
import { COPY } from "./copy.ts";

/** An entry of a list, with a line about it and the addresses behind it. */
export interface Term {
  name: string;
  text?: string;
  links?: readonly { href: string; name: string; about?: string }[];
}

/** A part of the page about where the data comes from and how the board reads it. */
export interface DataSection {
  id: string;
  heading: string;
  text?: readonly string[];
  terms?: readonly { name: string; text: string }[];
  lists?: readonly (readonly Term[])[];
  rules?: readonly string[];
}

const { sources, rules, probes, figures, contact, retention } = COPY.data;
const PLATFORMS: Readonly<Record<string, string>> = sources.platforms;

export const dataHandling = ({ platforms }: Catalog): readonly DataSection[] => [
  {
    id: "sources",
    heading: sources.heading,
    text: sources.text,
    terms: platforms.flatMap(({ id, name }) => {
      const text = PLATFORMS[id];
      return text === undefined ? [] : [{ name, text }];
    }),
  },
  { id: "status-rules", heading: rules.heading, rules: rules.list },
  { id: "probe-classes", heading: probes.heading, rules: probes.list },
  { id: "figures", heading: figures.heading, rules: figures.list },
  { id: "contact-pipeline", heading: contact.heading, rules: contact.list },
  { id: "retention", heading: retention.heading, text: retention.text },
];
