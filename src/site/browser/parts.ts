import { all, openOne } from "./dom.ts";

/** The part of the drawing that the reader has chosen, or null for the one that the page starts with. */
let chosen: string | null = null;

export function choosePart(button: HTMLElement): void {
  chosen = button.id;
}

export function showParts(): void {
  openOne(all("[data-part]"), chosen, "aria-expanded");
}
