import { afterEach, describe, expect, test, vi } from "vitest";
import { missingProtection, type Protection } from "../tools/protection/compare.ts";
import { expectedProtection, githubApi, reportedProtection } from "../tools/protection/github.ts";

const expected = expectedProtection();
const reviewers = expected.environments.flatMap((environment) => environment.reviewers);
const noReview = `Environment "production" doesn't wait for ${reviewers.join(", ")}.`;
const change = (edit: (protection: Protection) => void): string[] => {
  const actual = structuredClone(expected);
  edit(actual);
  return missingProtection(expected, actual);
};
const ruleset = (protection: Protection, name: string) => {
  const found = protection.rulesets.find((candidate) => candidate.name === name);
  if (found === undefined) throw new Error(`No ruleset ${name}`);
  return found;
};

describe("the expected protection", () => {
  test("covers both branches, the release tags and both environments", () => {
    expect(expected.rulesets.map(({ name }) => name).sort()).toEqual([
      "dev",
      "main",
      "release tags",
    ]);
    expect(expected.environments.map(({ name }) => name)).toEqual(["preview", "production"]);
  });

  test("asks for a pull request on dev and main", () => {
    for (const name of ["dev", "main"]) {
      const rule = ruleset(expected, name).rules.find(({ type }) => type === "pull_request");
      expect(rule?.parameters).toMatchObject({
        allowed_merge_methods: ["merge"],
        required_approving_review_count: 0,
        require_code_owner_review: false,
        require_last_push_approval: false,
      });
    }
  });
});

describe("the comparison", () => {
  test("passes when GitHub reports everything", () => {
    expect(change(() => undefined)).toEqual([]);
  });

  test("passes when GitHub leaves out the bypass list and holds one more rule", () => {
    const gaps = change((actual) => {
      delete ruleset(actual, "dev").bypass_actors;
      ruleset(actual, "dev").rules.push({ type: "required_signatures" });
      for (const environment of actual.environments) environment.adminsBypass = false;
    });
    expect(gaps).toEqual([]);
  });

  test.each(["dev", "main", "release tags"])("fails when the %s ruleset is gone", (name) => {
    const gaps = change((actual) => {
      actual.rulesets = actual.rulesets.filter((candidate) => candidate.name !== name);
    });
    expect(gaps).toEqual([`Ruleset "${name}" is missing.`]);
  });

  test.each(["preview", "production"])("fails when the %s environment is gone", (name) => {
    const gaps = change((actual) => {
      actual.environments = actual.environments.filter((candidate) => candidate.name !== name);
    });
    expect(gaps).toEqual([`Environment "${name}" is missing.`]);
  });

  test("fails when a ruleset is off, covers the wrong refs or lets someone bypass it", () => {
    const gaps = change((actual) => {
      const main = ruleset(actual, "main");
      main.enforcement = "disabled";
      main.target = "tag";
      main.bypass_actors = [{ actor_type: "RepositoryRole" }];
      main.conditions.ref_name.include = [];
    });
    expect(gaps).toEqual([
      'Ruleset "main" isn\'t active.',
      'Ruleset "main" covers the wrong kind of ref.',
      'Ruleset "main" has a bypass list.',
      'Ruleset "main" doesn\'t cover refs/heads/main.',
    ]);
  });

  test("fails when a rule is gone or a required check is dropped", () => {
    const gaps = change((actual) => {
      const dev = ruleset(actual, "dev");
      dev.rules = dev.rules.filter(({ type }) => type !== "deletion");
      const checks = dev.rules.find(({ type }) => type === "required_status_checks");
      (checks?.parameters?.["required_status_checks"] as unknown[]).pop();
    });
    expect(gaps).toEqual([
      'Ruleset "dev" has no "deletion" rule.',
      'Ruleset "dev" has a "required_status_checks" rule that differs from the file.',
    ]);
  });

  test("fails when a branch takes more than merge commits", () => {
    const gaps = change((actual) => {
      const rule = ruleset(actual, "dev").rules.find(({ type }) => type === "pull_request");
      if (rule) {
        rule.parameters = { ...rule.parameters, allowed_merge_methods: ["merge", "squash"] };
      }
    });
    expect(gaps).toEqual(['Ruleset "dev" has a "pull_request" rule that differs from the file.']);
  });

  test("fails when an environment opens to other branches, loses its reviewer or lets an administrator skip the review", () => {
    const gaps = change((actual) => {
      const [preview, production] = actual.environments;
      if (preview) preview.branches = [];
      if (production) {
        production.branches.push("dev");
        production.reviewers = [];
        production.adminsBypass = true;
      }
    });
    expect(gaps).toEqual([
      'Environment "preview" takes deploys from more than dev.',
      'Environment "production" takes deploys from more than main.',
      noReview,
      'Environment "production" lets an administrator deploy without the review.',
    ]);
  });
});

test("a second reviewer is a gap on production and none on preview, which has no reviewer", () => {
  const withReviewer = (name: string) =>
    change((actual) => {
      actual.environments.find((found) => found.name === name)?.reviewers.push("someone");
    });
  expect(withReviewer("production")).toEqual([noReview]);
  expect(withReviewer("preview")).toEqual([]);
});

test("GitHub's answers read as the protection they describe", async () => {
  const answers: Record<string, unknown> = {
    "repos/o/r/rulesets?per_page=100": expected.rulesets.map((_, id) => ({ id })),
    "repos/o/r/environments?per_page=100": {
      environments: [
        {
          name: "preview",
          protection_rules: [{ type: "branch_policy" }],
          deployment_branch_policy: { protected_branches: false, custom_branch_policies: true },
          can_admins_bypass: true,
        },
        {
          name: "production",
          protection_rules: [
            {
              type: "required_reviewers",
              reviewers: reviewers.map((login) => ({ reviewer: { login } })),
            },
            { type: "branch_policy" },
          ],
          deployment_branch_policy: { protected_branches: false, custom_branch_policies: true },
          can_admins_bypass: false,
        },
        { name: "open", deployment_branch_policy: null },
      ],
    },
    "repos/o/r/environments/preview/deployment-branch-policies": {
      branch_policies: [{ name: "dev", type: "branch" }],
    },
    "repos/o/r/environments/production/deployment-branch-policies": {
      branch_policies: [{ name: "main" }],
    },
  };
  expected.rulesets.forEach((found, id) => {
    answers[`repos/o/r/rulesets/${String(id)}`] = found;
  });
  const reported = await reportedProtection("o/r", (path) => Promise.resolve(answers[path]));
  expect(reported.environments[2]).toEqual({
    name: "open",
    reviewers: [],
    branches: [],
    adminsBypass: true,
  });
  expect(missingProtection(expected, reported)).toEqual([]);
});

describe("the GitHub reader", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test("sends its token and returns the answer", async () => {
    const fetch = vi.fn(() => Promise.resolve(Response.json({ ok: true })));
    vi.stubGlobal("fetch", fetch);
    await expect(githubApi("a-token")("repos/o/r")).resolves.toEqual({ ok: true });
    expect(fetch).toHaveBeenCalledWith(
      "https://api.github.com/repos/o/r",
      expect.objectContaining({
        headers: expect.objectContaining({ authorization: "Bearer a-token" }) as unknown,
      }),
    );
  });

  test("reads without a token, and an error answer fails the read", async () => {
    const fetch = vi.fn(() => Promise.resolve(new Response("", { status: 404 })));
    vi.stubGlobal("fetch", fetch);
    await expect(githubApi("")("repos/o/r")).rejects.toThrow("GitHub answered 404 to repos/o/r.");
    expect(JSON.stringify(fetch.mock.calls)).not.toContain("authorization");
  });
});
