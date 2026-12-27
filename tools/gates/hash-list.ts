import { createHash } from "node:crypto";

/** The longest phrase, in words, that a stored list can hold. */
export const MAX_PHRASE_WORDS = 3;

const EMAIL = /[a-z0-9][a-z0-9._%+-]*@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}/gi;
const HEX_SHA256 = /^[0-9a-f]{64}$/;

export function emailsIn(text: string): string[] {
  return text.match(EMAIL) ?? [];
}

/** Gives every spelling of one mailbox the same form: no case, no +tag, no dots in a Gmail name. */
export function canonicalEmail(email: string): string {
  const [local = "", domain = ""] = email.toLowerCase().split("@");
  const mailbox = local.replace(/\+.*$/, "");
  return domain === "gmail.com" || domain === "googlemail.com"
    ? `${mailbox.replaceAll(".", "")}@gmail.com`
    : `${mailbox}@${domain}`;
}

/** The hash a list holds for a value: an email address, or a phrase of up to three words. */
export function listEntry(value: string): string {
  const [email] = emailsIn(value);
  return hashOf(email === undefined ? squash(value) : canonicalEmail(email));
}

/** False for a line that no gate could find again, such as four words, or a name beside an address. */
export function fitsList(value: string): boolean {
  const [email] = emailsIn(value);
  return email === undefined ? candidatesIn(value).has(squash(value)) : email === value.trim();
}

export function hashOf(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

/** Reads a stored list: one SHA-256 hash to a line. A bad line fails without being printed. */
export function parseHashList(text: string): Set<string> {
  const hashes = new Set<string>();
  text.split("\n").forEach((raw, index) => {
    const line = raw.trim().toLowerCase();
    if (line === "") return;
    if (!HEX_SHA256.test(line)) {
      throw new Error(`Line ${String(index + 1)} of the stored list isn't a SHA-256 hash.`);
    }
    hashes.add(line);
  });
  return hashes;
}

/** Every value in one line of text that a list could hold, in canonical form. */
export function candidatesIn(line: string): Set<string> {
  const found = new Set(emailsIn(spellOutAddresses(line)).map(canonicalEmail));
  const text = line.normalize("NFC");
  // A word with a capital inside, such as "paperKite" or "McArthur", counts as one word and as two.
  for (const spelling of new Set([text, text.replace(/([a-z0-9])([A-Z])/g, "$1 $2")])) {
    const words = spelling.split(/[^\p{L}\p{N}]+/u).filter((word) => word !== "");
    for (let start = 0; start < words.length; start += 1) {
      for (
        let length = 1;
        length <= MAX_PHRASE_WORDS && start + length <= words.length;
        length += 1
      ) {
        found.add(squash(words.slice(start, start + length).join("")));
      }
    }
  }
  return found;
}

function squash(value: string): string {
  return value
    .normalize("NFC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "");
}

/** Turns "name at example dot com" and "name%40example.com" back into an address. */
function spellOutAddresses(line: string): string {
  return line
    .replace(/%40|&#64;/gi, "@")
    .replace(/\s*[[(]?\s*\bat\b\s*[\])]?\s*/gi, "@")
    .replace(/\s*[[(]?\s*\bdot\b\s*[\])]?\s*/gi, ".");
}
