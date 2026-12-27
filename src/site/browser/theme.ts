import { all, kept, root } from "./dom.ts";

const THEME = "theme";
const STILL = "still";

let theme = "system";
/** Motion starts paused for anyone who asked their system for less. */
let still = matchMedia("(prefers-reduced-motion: reduce)").matches;

export function chooseTheme(name: string): void {
  theme = name;
  kept.write(THEME, theme);
  showChoices();
}

export function toggleMotion(): void {
  still = !still;
  kept.write(STILL, String(still));
  showChoices();
}

/** Shows what the reader has chosen, on this page or on any other. */
export function showChoices(): void {
  theme = kept.read(THEME) ?? theme;
  still = (kept.read(STILL) ?? String(still)) === "true";
  root.dataset.theme = theme;
  root.classList.toggle("still", still);
  for (const button of all("[data-theme-choice]")) {
    button.setAttribute("aria-pressed", String(button.dataset.themeChoice === theme));
  }
  for (const button of all("[data-pause]")) button.setAttribute("aria-pressed", String(still));
}
