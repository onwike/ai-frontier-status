import { wirePath } from "../../looks/chart/wires.ts";
import { all } from "./dom.ts";

/** The movements that a dot has already begun. */
let begun: WeakSet<Element> | undefined;

/** Ties the wires to where the rows and the platforms are now, whatever the filter or the text size. */
export function arrangeWires(): void {
  const wires = document.querySelector<SVGSVGElement>(".wires");
  if (wires === null || !wires.checkVisibility()) return;
  const { top } = wires.getBoundingClientRect();
  const middles = new Map(
    all("[data-node]").flatMap((node): [string, number][] => {
      const { top: from, height } = node.getBoundingClientRect();
      const id = node.dataset.node;
      return height === 0 || id === undefined ? [] : [[id, Math.round(from - top + height / 2)]];
    }),
  );
  for (const line of all<SVGElement>("[data-from]")) {
    const from = middles.get(line.dataset.from ?? "");
    const to = middles.get(line.dataset.to ?? "");
    line.toggleAttribute("hidden", from === undefined || to === undefined);
    if (from === undefined || to === undefined) continue;
    const path = wirePath(from, to);
    if (line instanceof SVGPathElement) line.setAttribute("d", path);
    line.querySelector("animateMotion")?.setAttribute("path", path);
  }
  for (const end of all<SVGElement>("[data-end]")) {
    const y = middles.get(end.dataset.end ?? "");
    end.toggleAttribute("hidden", y === undefined);
    if (y !== undefined) end.setAttribute("cy", String(y));
  }
  sendNewDots();
}

/** Their times count from when the page opened, so dots that come later have to be sent off. */
function sendNewDots(): void {
  const movements = all<SVGAnimationElement>(".packet > *");
  if (begun !== undefined) {
    for (const movement of movements) if (!begun.has(movement)) movement.beginElement();
  }
  begun ??= new WeakSet();
  for (const movement of movements) begun.add(movement);
}
