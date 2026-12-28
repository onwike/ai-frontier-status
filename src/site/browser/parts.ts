import { all, openOne } from "./dom.ts";

/** The part of the drawing that the reader has chosen, or null for the one that the page starts with. */
let chosen: string | null = null;

export function choosePart(button: HTMLElement): void {
  chosen = button.id;
}

/** Shows the text of one part, and makes a button of every part. */
export function showParts(): void {
  const parts = all<HTMLButtonElement>("[data-part]");
  openOne(parts, chosen, "aria-expanded");
  for (const part of parts) part.disabled = false;
}
