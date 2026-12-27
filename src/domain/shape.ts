/** Data that isn't in the shape its reader expects. The message names the place and leaves the value out. */
export class ShapeError extends Error {
  override name = "ShapeError";
}
