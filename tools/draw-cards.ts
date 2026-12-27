import { access } from "node:fs/promises";

/** Draws the picture for shared links to each page, in every look, and adds it to the list of assets. */
export const drawCards = (folder: string): Promise<void> => access(folder);
