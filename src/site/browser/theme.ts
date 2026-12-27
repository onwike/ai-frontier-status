import { all, kept, root } from "./dom.ts";

const THEME = "theme";
const STILL = "still";

/** Reads the reader's choices. Motion starts paused for anyone who asked their system for less. */
let theme = kept.read(THEME) ?? "system";
let still =
  (kept.read(STILL) ?? String(matchMedia("(prefers-reduced-motion: reduce)").matches)) === "true";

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

export function showChoices(): void {
  root.dataset.theme = theme;
  root.classList.toggle("still", still);
  for (const button of all("[data-theme-choice]")) {
    button.setAttribute("aria-pressed", String(button.dataset.themeChoice === theme));
  }
  for (const button of all("[data-pause]")) button.setAttribute("aria-pressed", String(still));
}
