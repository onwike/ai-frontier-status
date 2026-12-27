import { all, one, say } from "./dom.ts";

/** The reader's place, and how many bars its chart has. Any other chart starts at its last bar. */
let chosen = { place: 0, bars: 0 };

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

const placeIn = ({ length }: readonly Point[]): number =>
  chosen.bars === length ? chosen.place : length - 1;

function choose(points: readonly Point[], wanted: number): Point | undefined {
  const place = Math.max(0, Math.min(points.length - 1, wanted));
  chosen = { place, bars: points.length };
  return points[place];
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
