import { candidatesIn, canonicalEmail, emailsIn, hashOf } from "./hash-list.ts";
import type { Source } from "./sources.ts";

export interface Rules {
  /** SHA-256 hashes of the values that may not appear. */
  hashes: ReadonlySet<string>;
  /** When set, every email address has to pass this test, whether or not a list names it. */
  allowsEmail?: (email: string) => boolean;
  /** Skips one planted value in the one folder where it belongs. */
  isPlanted?: (hash: string, path: string) => boolean;
  /** Skips a file whose text this gate doesn't read. */
  skipsFile?: (path: string) => boolean;
}

export interface Finding {
  source: Source;
  line: number;
}

/** Finds the lines that break the rules. */
export function scan(sources: Iterable<Source>, rules: Rules): Finding[] {
  const known = new Map<string, string>();
  const hash = (value: string): string => {
    let result = known.get(value);
    if (result === undefined) {
      result = hashOf(value);
      known.set(value, result);
    }
    return result;
  };
  const breaks = (line: string, path: string): boolean => {
    for (const candidate of candidatesIn(line)) {
      const candidateHash = hash(candidate);
      if (rules.hashes.has(candidateHash) && !rules.isPlanted?.(candidateHash, path)) return true;
    }
    if (rules.allowsEmail === undefined) return false;
    return emailsIn(line).some(
      (email) =>
        rules.allowsEmail?.(email) === false &&
        !rules.isPlanted?.(hash(canonicalEmail(email)), path),
    );
  };

  const findings: Finding[] = [];
  for (const source of sources) {
    const path = source.file?.path ?? "";
    if (source.file !== undefined && rules.skipsFile?.(path)) continue;
    source.text.split("\n").forEach((line, index) => {
      if (breaks(line, path)) findings.push({ source, line: index + 1 });
    });
  }
  return findings;
}
