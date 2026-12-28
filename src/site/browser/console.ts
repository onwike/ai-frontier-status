import { root } from "./dom.ts";
import { morph } from "./morph.ts";
import { chooseTheme, showChoices } from "./theme.ts";

const zone = new Intl.DateTimeFormat().resolvedOptions().timeZone;

/** Brings the page up to date with what the console answers. */
async function load(address: string, init: RequestInit = {}): Promise<void> {
  const response = await fetch(address, { ...init, headers: { "Time-Zone": zone } });
  if (!response.ok) throw new Error(`The console answered ${String(response.status)}.`);
  const page = new DOMParser().parseFromString(await response.text(), "text/html");
  morph(document.body, page.body);
  showChoices();
}

root.classList.add("js");
showChoices();

document.addEventListener("DOMContentLoaded", () => {
  showChoices();
  if (root.dataset.zone !== zone) void load(location.href);
});

document.addEventListener("click", ({ target }) => {
  const key = target instanceof Element ? target.closest<HTMLElement>("[data-theme-choice]") : null;
  if (key !== null) chooseTheme(key.dataset.themeChoice ?? "");
});

// A choice counts as soon as somebody makes it.
document.addEventListener("change", ({ target }) => {
  const isChoice =
    target instanceof HTMLSelectElement ||
    (target instanceof HTMLInputElement && target.type === "radio");
  if (isChoice) target.form?.requestSubmit();
});

document.addEventListener("submit", (event) => {
  const form = event.target;
  if (!(form instanceof HTMLFormElement)) return;
  event.preventDefault();
  const section = form.closest("section");
  const body = new URLSearchParams([...new FormData(form)] as string[][]);
  // A number that stands unsaved in another form gives way to the one that holds.
  for (const other of document.forms) if (other !== form) other.reset();
  load(form.action, { method: "POST", body })
    .then(() => {
      // The answer is the first page, also for a form among the older submissions.
      history.replaceState(null, "", "/");
      // A key that is gone leaves the focus to the heading of its section.
      if (!form.isConnected) section?.querySelector("h2")?.focus();
    })
    .catch(() => {
      // A fresh page shows what holds, or leads to the sign-in.
      location.reload();
    });
});
