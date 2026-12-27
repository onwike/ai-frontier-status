import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { listEntry, parseHashList } from "./hash-list.ts";
import { readPullRequest } from "./pull-request.ts";
import { scan, type Finding, type Rules } from "./scan.ts";
import { commitHolding, pullRequestSources, repositorySources, type Source } from "./sources.ts";

export type GateName = "pii" | "terms";

export interface GateRun {
  gate: GateName;
  /** The clone to read. Its files are only ever read as text. */
  repo: string;
  /** GitHub's event file, or the pull request as its API returns it. */
  pullRequestPath?: string | undefined;
  /** The list from the CI secret, or nothing when the run has no access to it. */
  storedList: string;
  /** Fails the run when the stored list is missing. */
  needsStoredList: boolean;
}

export interface GateResult {
  passed: boolean;
  lines: string[];
}

export const NEEDS_MAINTAINER = "This check needs a maintainer run.";

/** The gate's own files: its allowlist, and the planted values that prove it still finds things. */
const ROOT = join(import.meta.dirname, "../..");
const PLANTED = "tests/gates/planted";
/** Files whose text comes from elsewhere, which the term gate doesn't read. */
const NOT_WRITTEN_HERE = /^tests\/fixtures\/feeds\/|^package-lock\.json$/;

const TITLE: Record<GateName, string> = { pii: "PII gate", terms: "Term gate" };

export function runGate(run: GateRun): GateResult {
  const title = TITLE[run.gate];
  if (run.storedList.trim() === "" && run.needsStoredList) {
    return { passed: false, lines: [NEEDS_MAINTAINER] };
  }

  const testList = parseHashList(readFileSync(join(ROOT, PLANTED, `${run.gate}-list.txt`), "utf8"));
  const rules = rulesFor(run.gate, new Set([...testList, ...parseHashList(run.storedList)]));
  const planted = plantedSources(run.gate);
  if (planted.some((source) => scan([source], rules).length === 0)) {
    return { passed: false, lines: [`${title}: it no longer finds its own planted values.`] };
  }
  const plantedHashes = new Set(planted.map((source) => listEntry(source.text)));

  const sources = [
    ...repositorySources(run.repo),
    ...pullRequestSources(readPullRequest(run.pullRequestPath)),
  ];
  const findings = scan(sources, {
    ...rules,
    isPlanted: (hash, path) =>
      plantedHashes.has(hash) && path.startsWith(`${PLANTED}/${run.gate}-`),
    ...(run.gate === "terms" && { skipsFile: (path: string) => NOT_WRITTEN_HERE.test(path) }),
  });
  if (findings.length > 0) {
    const lines = findings.map((found) => `${title}: ${place(run.repo, found, rules)}`);
    return { passed: false, lines };
  }
  const list = run.storedList.trim() === "" ? "the test list only" : "the stored list";
  return { passed: true, lines: [`${title}: clean, read against ${list}.`] };
}

function rulesFor(gate: GateName, hashes: Set<string>): Rules {
  if (gate === "terms") return { hashes };
  const allowed = JSON.parse(readFileSync(join(ROOT, "config/pii-allowlist.json"), "utf8")) as {
    emailDomains: string[];
    emailAddresses: string[];
  };
  return {
    hashes,
    allowsEmail: (email) => {
      const address = email.toLowerCase();
      return (
        allowed.emailAddresses.includes(address) ||
        allowed.emailDomains.some((domain) => address.endsWith(`@${domain}`))
      );
    },
  };
}

/** Each planted file holds one value, and the gate has to find every one of them. */
function plantedSources(gate: GateName): Source[] {
  return readdirSync(join(ROOT, PLANTED))
    .filter((file) => file.startsWith(`${gate}-value`))
    .map((file) => ({ where: file, text: readFileSync(join(ROOT, PLANTED, file), "utf8") }));
}

/** Where a finding stands. A file's name stays out of it when the name breaks the rules too. */
function place(repo: string, { source, line }: Finding, rules: Rules): string {
  if (source.file === undefined) return source.where;
  const { path, blob } = source.file;
  const file = scan([{ where: path, text: path }], rules).length > 0 ? "a file" : path;
  return `${file}, line ${String(line)}, first in commit ${commitHolding(repo, blob)}`;
}
