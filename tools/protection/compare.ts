/** The parts of GitHub's answers that the read-back compares. */
export interface Ruleset {
  name: string;
  target: string;
  enforcement: string;
  /** GitHub leaves this out when the reader has no write access to the ruleset. */
  bypass_actors?: unknown[];
  conditions: { ref_name: { include: string[]; exclude: string[] } };
  rules: Rule[];
}

export interface Rule {
  type: string;
  parameters?: Record<string, unknown>;
}

export interface Environment {
  name: string;
  branches: string[];
  reviewers: string[];
  /** Whether an administrator can deploy without waiting for the reviewers. */
  adminsBypass: boolean;
}

export interface Protection {
  rulesets: Ruleset[];
  environments: Environment[];
}

/**
 * Lists what GitHub no longer enforces as the files say, one line for each gap. GitHub may hold more
 * rules, refs and required checks than the files.
 */
export function missingProtection(expected: Protection, actual: Protection): string[] {
  return [
    ...expected.rulesets.flatMap((ruleset) =>
      rulesetGaps(
        ruleset,
        actual.rulesets.find(({ name }) => name === ruleset.name),
      ),
    ),
    ...expected.environments.flatMap((environment) =>
      environmentGaps(
        environment,
        actual.environments.find(({ name }) => name === environment.name),
      ),
    ),
  ];
}

function rulesetGaps(expected: Ruleset, actual: Ruleset | undefined): string[] {
  const label = `Ruleset "${expected.name}"`;
  if (actual === undefined) return [`${label} is missing.`];
  const gaps: string[] = [];
  if (actual.enforcement !== "active") gaps.push(`${label} isn't active.`);
  if (actual.target !== expected.target) gaps.push(`${label} covers the wrong kind of ref.`);
  if ((actual.bypass_actors ?? []).length > 0) gaps.push(`${label} has a bypass list.`);
  const { include, exclude } = actual.conditions.ref_name;
  if (!holds(include, expected.conditions.ref_name.include) || exclude.length > 0) {
    gaps.push(`${label} doesn't cover ${expected.conditions.ref_name.include.join(", ")}.`);
  }
  for (const rule of expected.rules) {
    const match = actual.rules.find(({ type }) => type === rule.type);
    if (match === undefined) {
      gaps.push(`${label} has no "${rule.type}" rule.`);
    } else if (
      !holds(match.parameters ?? {}, rule.parameters ?? {}) ||
      // A longer list of merge methods allows more, so none may be there beyond the expected ones.
      !holds(
        rule.parameters?.["allowed_merge_methods"],
        match.parameters?.["allowed_merge_methods"],
      )
    ) {
      gaps.push(`${label} has a "${rule.type}" rule that differs from the file.`);
    }
  }
  return gaps;
}

function environmentGaps(expected: Environment, actual: Environment | undefined): string[] {
  const label = `Environment "${expected.name}"`;
  if (actual === undefined) return [`${label} is missing.`];
  const gaps: string[] = [];
  if (actual.branches.length === 0 || !holds(expected.branches, actual.branches)) {
    gaps.push(`${label} takes deploys from more than ${expected.branches.join(", ")}.`);
  }
  // One reviewer is enough for a deploy, so a second one lets it go ahead without the first.
  const others = expected.reviewers.length > 0 && !holds(expected.reviewers, actual.reviewers);
  if (others || !holds(actual.reviewers, expected.reviewers)) {
    gaps.push(`${label} doesn't wait for ${expected.reviewers.join(", ")}.`);
  }
  if (actual.adminsBypass && !expected.adminsBypass) {
    gaps.push(`${label} lets an administrator deploy without the review.`);
  }
  return gaps;
}

/** True when everything in the expected value is in the actual one. List order doesn't matter. */
function holds(actual: unknown, expected: unknown): boolean {
  if (Array.isArray(expected)) {
    return (
      Array.isArray(actual) &&
      expected.every((item) => actual.some((candidate) => holds(candidate, item)))
    );
  }
  if (typeof expected === "object" && expected !== null) {
    if (typeof actual !== "object" || actual === null) return false;
    const fields = actual as Record<string, unknown>;
    return Object.entries(expected).every(([key, value]) => holds(fields[key], value));
  }
  return actual === expected;
}
