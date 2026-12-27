export const root = document.documentElement;

export const one = (selector: string): HTMLElement | null => document.querySelector(selector);

export const all = <E extends Element = HTMLElement>(selector: string): E[] => [
  ...document.querySelectorAll<E>(selector),
];

/** Opens what the chosen button controls, or what the page starts with, and closes the rest. */
export function openOne(
  buttons: readonly HTMLElement[],
  chosen: string | null,
  attribute: "aria-selected" | "aria-expanded",
): void {
  const open =
    buttons.find(({ id }) => id === chosen) ?? buttons.find(({ dataset }) => "first" in dataset);
  for (const button of buttons) {
    button.setAttribute(attribute, String(button === open));
    const panel = document.getElementById(button.getAttribute("aria-controls") ?? "");
    if (panel !== null) panel.hidden = button !== open;
  }
}

/** Has a screen reader say something. The pause makes it repeat a line that hasn't changed. */
export function say(text: string, selector = "[data-status]"): void {
  const status = one(selector);
  if (status === null) return;
  status.textContent = "";
  setTimeout(() => {
    status.textContent = text;
  }, 50);
}

/** What the reader has chosen for good. A browser that keeps nothing for the site has no choices. */
export const kept = {
  read(name: string): string | null {
    try {
      return localStorage.getItem(name);
    } catch {
      return null;
    }
  },
  write(name: string, value: string): void {
    try {
      localStorage.setItem(name, value);
    } catch {
      // The choice then holds until the page is left.
    }
  },
};
