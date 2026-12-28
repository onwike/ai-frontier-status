/** Data that isn't in the shape its reader expects. The message names the place and leaves the value out. */
export class ShapeError extends Error {
  override name = "ShapeError";
}

export type Fields = Readonly<Record<string, unknown>>;

export function parseJson(body: string): unknown {
  try {
    return JSON.parse(body);
  } catch {
    throw new ShapeError("The text isn't JSON.");
  }
}

export function record(value: unknown, place: string): Fields {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new ShapeError(`${place} isn't an object.`);
  }
  return value as Fields;
}

/** Reads each object of a list, and hands its place along so an error can name it. */
export function each<T>(
  value: unknown,
  place: string,
  read: (entry: Fields, place: string) => T,
): T[] {
  if (!Array.isArray(value)) throw new ShapeError(`${place} isn't a list.`);
  return value.map((entry: unknown, index) => {
    const at = `${place}[${String(index)}]`;
    return read(record(entry, at), at);
  });
}

export function text(value: unknown, place: string): string {
  if (typeof value !== "string" || value === "") throw new ShapeError(`${place} isn't text.`);
  return value;
}

export function number(value: unknown, place: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new ShapeError(`${place} isn't a number.`);
  }
  return value;
}

/** Reads a whole number, zero or above. */
export function count(value: unknown, place: string): number {
  const amount = number(value, place);
  if (!Number.isSafeInteger(amount) || amount < 0) throw new ShapeError(`${place} isn't a count.`);
  return amount;
}

/** Reads a moment in any common notation and gives it as UTC text. */
export function time(value: unknown, place: string): string {
  const at = new Date(text(value, place));
  if (Number.isNaN(at.getTime())) throw new ShapeError(`${place} isn't a time.`);
  return at.toISOString();
}

/** Translates a word from a fixed vocabulary. A word outside it is an error. */
export function translate<T>(
  value: unknown,
  vocabulary: Readonly<Record<string, T>>,
  place: string,
): T {
  const word = text(value, place);
  const meaning = Object.hasOwn(vocabulary, word) ? vocabulary[word] : undefined;
  if (meaning === undefined) throw new ShapeError(`${place} holds an unknown word.`);
  return meaning;
}
