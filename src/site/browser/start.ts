import { clearSelection, filterBy, select, showBoard } from "./board.ts";
import { root } from "./dom.ts";
import { choosePart, showParts } from "./parts.ts";
import { pointAt, showReading, step } from "./reading.ts";
import { follow, keepFresh, showAge } from "./refresh.ts";
import { replay, showReplay } from "./replay.ts";
import {
  closeSearch,
  isBesideSearch,
  moveInSearch,
  openSearch,
  search,
  showFound,
} from "./search.ts";
import { chooseTab, moveInTabs, showTabs } from "./tabs.ts";
import { chooseTheme, showChoices, toggleMotion } from "./theme.ts";

/** Runs the page. A look can add what it has to arrange whenever something on the page moves. */
export function start(arrange: () => void): void {
  root.classList.add("js");
  showChoices();

  const show = (): void => {
    showChoices();
    showMenu();
    showBoard();
    showReading();
    showTabs();
    showParts();
    showFound();
    showAge();
    showReplay();
    arrange();
  };

  document.addEventListener("DOMContentLoaded", () => {
    show();
    keepFresh(show);
    // Text gets its final size only with the page's own font.
    void document.fonts.ready.then(show);
    addEventListener("resize", show);
    // A choice on another page holds here too, in another tab or after going back.
    addEventListener("storage", show);
    addEventListener("pageshow", show);
    addEventListener("pagehide", () => {
      menuIsOpen = false;
      closeSearch();
    });
  });

  document.addEventListener("click", (event) => {
    if (isBesideSearch(event.target)) closeSearch();
    const control =
      event.target instanceof Element ? event.target.closest<HTMLElement>("a, button") : null;
    if (control === null) return;
    if (control instanceof HTMLAnchorElement) {
      const { dataset } = control;
      const isForScript = "range" in dataset || "replay" in dataset;
      if (!isForScript || event.metaKey || event.ctrlKey || event.shiftKey) return;
      event.preventDefault();
      if ("replay" in dataset) replay();
      else void follow(control, show);
      return;
    }
    press(control);
    show();
  });

  document.addEventListener("input", (event) => {
    if (event.target instanceof HTMLElement && "query" in event.target.dataset) search();
  });

  document.addEventListener("keydown", (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest("#search")) moveInSearch(event);
    if (target?.matches("[role=tab]")) {
      moveInTabs(event, target);
      showTabs();
    }
    if (target?.closest("[data-step]") && (event.key === "Home" || event.key === "End")) {
      event.preventDefault();
      step(event.key === "Home" ? -Infinity : Infinity);
      showReading();
    }
  });

  const read = ({ target, clientX }: PointerEvent): void => {
    const plot = target instanceof Element ? target.closest<SVGSVGElement>("[data-points]") : null;
    if (plot === null) return;
    pointAt(plot, clientX);
    showReading();
  };
  document.addEventListener("pointerup", read);
  document.addEventListener("pointermove", (event) => {
    // A finger that goes up or down scrolls the page.
    const isSideways = Math.abs(event.movementX) > Math.abs(event.movementY);
    if (event.pointerType !== "touch" || isSideways) read(event);
  });
}

let menuIsOpen = false;

function showMenu(): void {
  root.classList.toggle("menu-open", menuIsOpen);
  document.querySelector("[data-menu]")?.setAttribute("aria-expanded", String(menuIsOpen));
}

function press(control: HTMLElement): void {
  const { dataset } = control;
  if ("menu" in dataset) menuIsOpen = !menuIsOpen;
  else if ("filter" in dataset) filterBy(control);
  else if (dataset.themeChoice !== undefined) chooseTheme(dataset.themeChoice);
  else if ("pause" in dataset) toggleMotion();
  else if ("search" in dataset) openSearch(control);
  else if ("close" in dataset) closeSearch();
  else if (dataset.select !== undefined) select(dataset.select);
  else if ("clear" in dataset) clearSelection();
  else if (dataset.step !== undefined) step(Number(dataset.step));
  else if (control.role === "tab") chooseTab(control);
  else if ("part" in dataset) choosePart(control);
}
