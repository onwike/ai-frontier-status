import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const FOLDER = join(import.meta.dirname, "../../fixtures/feeds");

/** The path of every saved response, which starts with the feed's format. */
export const CAPTURES = readdirSync(FOLDER, { recursive: true, encoding: "utf8" })
  .filter((path) => /\.(?:json|xml)$/.test(path) && !path.endsWith(".source.json"))
  .sort();

export const capture = (path: string): string => readFileSync(join(FOLDER, path), "utf8");

/** Where and when a response was captured, from the file beside it. */
export const sourceOf = (path: string) =>
  JSON.parse(capture(path.replace(/\.\w+$/, ".source.json"))) as {
    url: string;
    capturedAt: string;
    sha256: string;
  };

/** A capture with one passage changed, for an answer no saved response shows. */
export function edited(path: string, passage: string, replacement: string): string {
  const body = capture(path);
  if (!body.includes(passage)) throw new Error(`${path} doesn't hold the passage to change.`);
  return body.replace(passage, () => replacement);
}

/** Google's open incident on its own, with some of its fields changed. */
export function googleIncident(changes: object): string {
  const [incident] = JSON.parse(capture("google-cloud/open-incident.json")) as [object];
  return JSON.stringify([{ ...incident, ...changes }]);
}
