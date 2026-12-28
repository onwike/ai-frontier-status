import { inWords } from "../../domain/posture.ts";
import { capitalized } from "../../pages/sentences.ts";
import { all, one, say } from "./dom.ts";

const dialog = () => document.querySelector<HTMLDialogElement>("#search");
const query = () => document.querySelector<HTMLInputElement>("[data-query]");

/** Opens the search from a key. The dialog gives the focus back to what had it before. */
export function openSearch(key: HTMLElement): void {
  key.focus();
  const field = query();
  if (field !== null) field.value = "";
  showFound();
  dialog()?.showModal();
  field?.focus();
}

export const closeSearch = (): void => dialog()?.close();

/** A click beside the dialog lands on the dialog itself. */
export const isBesideSearch = (target: EventTarget | null): boolean =>
  target !== null && target === dialog();

export function search(): void {
  const count = showFound();
  const results = count === 1 ? "result" : "results";
  say(count === 0 ? "No matches." : `${capitalized(inWords(count))} ${results}.`, "[data-found]");
}

export function showFound(): number {
  const words = (query()?.value ?? "").toLowerCase().split(/\s+/);
  let count = 0;
  for (const entry of all("[data-name]")) {
    entry.hidden = !words.every((word) => (entry.dataset.name ?? "").includes(word));
    if (!entry.hidden) count += 1;
  }
  const none = one("[data-none]");
  if (none !== null) none.hidden = count > 0;
  return count;
}

/** The arrow keys go through what was found, and round from the last to the first. */
export function moveInSearch(event: KeyboardEvent): void {
  if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
  const links = all<HTMLAnchorElement>("[data-name]:not([hidden]) a");
  if (links.length === 0) return;
  event.preventDefault();
  const at = links.findIndex((link) => link === document.activeElement);
  const next = event.key === "ArrowDown" ? at + 1 : at < 0 ? -1 : at - 1;
  links.at(next % links.length)?.focus();
}
