import { all, one, say } from "./dom.ts";

/** The time of the bar that the reader looks at, or null for the last one. */
let chosen: string | null = null;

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

const placeIn = (points: readonly Point[]): number => {
  const place = points.findIndex(({ time }) => time === chosen);
  return place < 0 ? points.length - 1 : place;
};

function choose(points: readonly Point[], place: number): Point | undefined {
  const point = points[Math.max(0, Math.min(points.length - 1, place))];
  chosen = point === undefined || point === points.at(-1) ? null : point.time;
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
  const point = points[place];
  if (point === undefined) return;
  value.textContent = point.value;
  value.className = `mono ${point.state}`;
  time.textContent = point.time;
  const x = (place * plot.viewBox.baseVal.width) / points.length;
  for (const cursor of plot.querySelectorAll("rect")) cursor.setAttribute("x", x.toFixed(1));
}
