import { all, one, say } from "./dom.ts";

/** The bar that the reader looks at, or null for the last one. Any other chart starts at its last bar. */
let chosen: { time: string; place: number; bars: number } | null = null;

interface Point {
  time: string;
  value: string;
  state: string;
}

const plotInView = () => all<SVGSVGElement>("[data-points]").find((plot) => plot.checkVisibility());

function pointsOf(plot: SVGSVGElement): Point[] {
  return (plot.dataset.points ?? "").split(";").map((point) => {
    const [time = "", value = "", state = ""] = point.split("|");
    return { time, value, state };
  });
}

/** The reader's bar moves to the left as time goes on. Its time can come twice in one chart. */
function placeIn(points: readonly Point[]): number {
  const last = points.length - 1;
  if (chosen?.bars !== points.length) return last;
  const { time, place } = chosen;
  const found = points.findLastIndex((point, index) => point.time === time && index <= place);
  return found < 0 ? last : found;
}

function choose(points: readonly Point[], wanted: number): Point | undefined {
  const last = points.length - 1;
  const place = Math.max(0, Math.min(last, wanted));
  const point = points[place];
  chosen = point && place < last ? { time: point.time, place, bars: points.length } : null;
  return point;
}

/** Moves to an earlier or a later bar, or to either end. */
export function step(by: number): void {
  const plot = plotInView();
  if (plot === undefined) return;
  const points = pointsOf(plot);
  const point = choose(points, placeIn(points) + by);
  if (point)
    say(`${point.time}: ${point.value}${point.value.endsWith("%") ? " availability" : ""}`);
}

export function pointAt(plot: SVGSVGElement, clientX: number): void {
  const { left, width } = plot.getBoundingClientRect();
  const points = pointsOf(plot);
  choose(points, Math.floor(((clientX - left) / width) * points.length));
}

export function showReading(): void {
  const plot = plotInView();
  const value = one("[data-value]");
  const time = one("[data-time]");
  if (plot === undefined || value === null || time === null) return;
  const points = pointsOf(plot);
  const place = placeIn(points);
  // The reader's bar may have a new place, or be gone.
  const point = choose(points, place);
  if (point === undefined) return;
  value.textContent = point.value;
  value.className = `mono ${point.state}`;
  time.textContent = point.time;
  const x = (place * plot.viewBox.baseVal.width) / points.length;
  for (const cursor of plot.querySelectorAll("rect")) cursor.setAttribute("x", x.toFixed(1));
}
