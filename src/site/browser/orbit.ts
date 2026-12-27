import { root } from "./dom.ts";
import { start } from "./start.ts";

let isInView = true;
let watcher: IntersectionObserver | undefined;

/** The dots on the map rest while nobody can see them, and when the reader wants no motion. */
function rest(): void {
  const wires = document.querySelector<SVGSVGElement>(".wires");
  if (wires === null) return;
  watcher ??= new IntersectionObserver((entries) => {
    isInView = entries.at(-1)?.isIntersecting ?? true;
    rest();
  });
  watcher.observe(wires);
  if (isInView && !root.classList.contains("still")) wires.unpauseAnimations();
  else wires.pauseAnimations();
}

start(rest);
