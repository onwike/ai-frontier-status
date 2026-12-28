import { all, one, root, say } from "./dom.ts";

/** How long the trouble takes from the platform to the last provider, and a name to show. */
const WAY_MS = 4600;
const NAME_MS = 400;

let steps: Animation[] = [];

/** Leads to the last cascade and shows its names one after the other, each at its place in time. */
export function replay(): void {
  one("#spread")?.scrollIntoView({ block: "nearest" });
  const told = all("#spread :is(p, li)").map(({ textContent }) => textContent);
  say(told.join(". "));
  stop();
  if (root.classList.contains("still")) return;
  const places = all<SVGCircleElement>("#spread circle").map(
    ({ cx }) => cx.baseVal.valueInSpecifiedUnits,
  );
  const first = places[0] ?? 0;
  const way = (places.at(-1) ?? 0) - first;
  const appear = (name: Element, index: number): Animation => {
    // Whoever was in trouble in the same minute as the platform still comes after it.
    const share = way === 0 ? index : ((places[index] ?? 0) - first) / way;
    const timing = { delay: share * WAY_MS, duration: NAME_MS, fill: "backwards" } as const;
    return name.animate({ opacity: [0, 1] }, timing);
  };
  steps = [
    ...["circle", "text", "li"].flatMap((part) => all(`#spread ${part}`).map(appear)),
    ...all("#spread .spread-reach").map((line) =>
      line.animate({ strokeDasharray: ["0 1", "1 0"] }, WAY_MS),
    ),
  ];
}

/** Shows the whole drawing once trouble has taken the key away, or the reader wants no motion. */
export function showReplay(): void {
  if (one("[data-replay]") === null || root.classList.contains("still")) stop();
}

function stop(): void {
  for (const step of steps) step.cancel();
  steps = [];
}
