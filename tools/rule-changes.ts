import type { RuleChange } from "../src/pages/engineering-data.ts";

/** The files with the rules of the states, the probes, the cascades, the availability and the reliability. */
export const RULES: readonly string[] = [];

/** The pull requests that test a change of the status rules before they make it, the newest first. */
export const ruleChanges: (repo: string, address: string) => RuleChange[] = () => [];
