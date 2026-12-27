import { all } from "./dom.ts";

/** The tab that the reader has opened, or null for the one that the page starts with. */
let chosen: string | null = null;

const tabs = () => all("[role=tab]");

export function chooseTab(tab: HTMLElement): void {
  chosen = tab.id;
}

export function showTabs(): void {
  const open =
    tabs().find(({ id }) => id === chosen) ?? tabs().find(({ dataset }) => "first" in dataset);
  for (const tab of tabs()) {
    const isOpen = tab === open;
    tab.setAttribute("aria-selected", String(isOpen));
    tab.tabIndex = isOpen ? 0 : -1;
    const panel = document.getElementById(tab.getAttribute("aria-controls") ?? "");
    if (panel !== null) panel.hidden = !isOpen;
  }
}

/** The arrow keys go round the tabs, and Home and End go to either end. */
export function moveInTabs(event: KeyboardEvent, from: Element): void {
  const places = tabs();
  const at = places.findIndex((tab) => tab === from);
  const moves: Record<string, number> = {
    ArrowRight: at + 1,
    ArrowLeft: at - 1,
    Home: 0,
    End: -1,
  };
  const to = moves[event.key];
  const tab = to === undefined ? undefined : places.at(to % places.length);
  if (tab === undefined) return;
  event.preventDefault();
  chooseTab(tab);
  tab.focus();
}
