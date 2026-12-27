import { all, one, root, say } from "./dom.ts";

/** The row or platform that the reader has selected, or nothing. */
let selected = "";

export function filterBy(button: HTMLElement): void {
  // The list keeps its height, so that the platforms beside it stay where they are.
  if (button.dataset.filter === "all") root.style.removeProperty("--rows-height");
  else if (root.dataset.show !== button.dataset.filter) {
    root.style.setProperty("--rows-height", `${String(one(".rows")?.offsetHeight ?? 0)}px`);
  }
  root.dataset.show = button.dataset.filter;
  say(button.dataset.say ?? "");
}

export function select(id: string): void {
  selected = id === selected ? "" : id;
  say(one(`[data-panel="${selected}"]`)?.dataset.say ?? "");
}

/** Goes back to the list and to the row that was selected, or to the filter that hides the row. */
export function clearSelection(): void {
  const button = one(`[data-select="${selected}"]`);
  select("");
  (button?.checkVisibility() ? button : one("[data-filter][aria-pressed=true]"))?.focus();
}

export function showBoard(): void {
  const shown = root.dataset.show ?? "all";
  for (const button of all("[data-filter]")) {
    button.setAttribute("aria-pressed", String(button.dataset.filter === shown));
  }
  if (one(`[data-node="${selected}"]`) === null) selected = "";
  for (const node of all("[data-node]")) {
    const { node: id = "", links = "" } = node.dataset;
    const related = selected === "" || id === selected || links.split(" ").includes(selected);
    node.classList.toggle("selected", id === selected);
    node.classList.toggle("dim", !related);
    for (const end of all<SVGElement>(`[data-end="${id}"]`)) end.classList.toggle("off", !related);
  }
  for (const wire of all<SVGElement>("[data-from]")) {
    const { from, to } = wire.dataset;
    wire.classList.toggle("off", selected !== "" && from !== selected && to !== selected);
  }
  for (const button of all("[data-select]")) {
    button.setAttribute("aria-pressed", String(button.dataset.select === selected));
  }
  for (const panel of all("[data-panel]")) panel.hidden = panel.dataset.panel !== selected;
}
