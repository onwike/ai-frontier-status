import type { Owner } from "../pages/frame.ts";

const TEXT = /\S/;
const ADDRESS = /^https:\/\/\S+$/;
const DETAILS = [
  ["name", TEXT],
  ["about", TEXT],
  ["linkedin", ADDRESS],
  ["resume", ADDRESS],
] as const;

/** Who runs the site, from a setting with JSON text. What is missing or damaged there stays off the pages. */
export function ownerIn(text: string | undefined): Owner {
  if (text === undefined) return {};
  const given = objectIn(text);
  if (given === null) {
    console.error("The setting OWNER holds no JSON object.");
    return {};
  }
  const owner: Owner = {};
  for (const [name, form] of DETAILS) {
    const value = given[name];
    if (value === undefined) continue;
    if (typeof value === "string" && form.test(value)) owner[name] = value;
    else console.error(`The setting OWNER has no fitting ${name}.`);
  }
  return owner;
}

function objectIn(text: string): Record<string, unknown> | null {
  try {
    const given: unknown = JSON.parse(text);
    const isObject = typeof given === "object" && given !== null && !Array.isArray(given);
    return isObject ? (given as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}
