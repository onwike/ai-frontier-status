import { all, openOne } from "./dom.ts";

/** The tab that the reader has opened, or null for the one that the page starts with. */
let chosen: string | null = null;

const tabs = () => all("[role=tab]");

/** Opens a tab, and brings it into view where its row cuts it off. */
export function chooseTab(tab: HTMLElement): void {
  chosen = tab.id;
  const row = tab.closest(".tabs");
  if (row === null) return;
  const { left, right } = tab.getBoundingClientRect();
  const edges = row.getBoundingClientRect();
  row.scrollLeft += Math.min(0, left - edges.left) + Math.max(0, right - edges.right);
}

/** Shows what one tab opens, and lets the Tab key go from that tab to its content. */
export function showTabs(): void {
  openOne(tabs(), chosen, "aria-selected");
  for (const tab of tabs()) tab.tabIndex = tab.ariaSelected === "true" ? 0 : -1;
  for (const panel of all("[role=tabpanel]")) panel.tabIndex = 0;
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
