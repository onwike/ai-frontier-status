import type { Catalog } from "../domain/catalog.ts";

/** A part of the page about where the data comes from and how the board reads it. */
export interface DataSection {
  id: string;
  heading: string;
  text?: readonly string[];
  terms?: readonly { name: string; text: string }[];
  rules?: readonly string[];
}

export const dataHandling: (catalog: Catalog) => readonly DataSection[] = () => [];
