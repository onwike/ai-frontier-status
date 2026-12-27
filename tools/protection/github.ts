import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Environment, Protection, Ruleset } from "./compare.ts";

export type GetJson = (path: string) => Promise<unknown>;

const DIRECTORY = join(import.meta.dirname, "../../.github/protection");

/** The protection this repository expects, from the files that also create it. */
export function expectedProtection(): Protection {
  const read = (file: string): unknown => JSON.parse(readFileSync(join(DIRECTORY, file), "utf8"));
  return {
    rulesets: readdirSync(DIRECTORY)
      .filter((file) => file.startsWith("ruleset-"))
      .map((file) => read(file) as Ruleset),
    environments: read("environments.json") as Environment[],
  };
}

/** The protection GitHub reports for a repository. */
export async function reportedProtection(repository: string, get: GetJson): Promise<Protection> {
  const base = `repos/${repository}`;
  const summaries = (await get(`${base}/rulesets?per_page=100`)) as { id: number }[];
  const { environments } = (await get(`${base}/environments?per_page=100`)) as {
    environments: ReportedEnvironment[];
  };
  return {
    rulesets: await Promise.all(
      summaries.map(async ({ id }) => (await get(`${base}/rulesets/${String(id)}`)) as Ruleset),
    ),
    environments: await Promise.all(
      environments.map(async (environment) => ({
        name: environment.name,
        reviewers: (environment.protection_rules ?? []).flatMap((rule) =>
          (rule.reviewers ?? []).map(({ reviewer }) => reviewer.login ?? ""),
        ),
        branches:
          environment.deployment_branch_policy?.custom_branch_policies === true
            ? await allowedBranches(`${base}/environments/${environment.name}`, get)
            : [],
        adminsBypass: environment.can_admins_bypass !== false,
      })),
    ),
  };
}

interface ReportedEnvironment {
  name: string;
  protection_rules?: { type: string; reviewers?: { reviewer: { login?: string } }[] }[];
  deployment_branch_policy: { custom_branch_policies: boolean } | null;
  /** The bypass counts as on when GitHub leaves this out. */
  can_admins_bypass?: boolean;
}

async function allowedBranches(environment: string, get: GetJson): Promise<string[]> {
  const { branch_policies } = (await get(`${environment}/deployment-branch-policies`)) as {
    branch_policies: { name: string; type?: string }[];
  };
  return branch_policies.map(({ name, type }) => (type === "tag" ? `tag ${name}` : name));
}

export function githubApi(token: string | undefined): GetJson {
  return async (path) => {
    const response = await fetch(`https://api.github.com/${path}`, {
      headers: {
        accept: "application/vnd.github+json",
        "x-github-api-version": "2022-11-28",
        ...(token === undefined || token === "" ? {} : { authorization: `Bearer ${token}` }),
      },
    });
    if (!response.ok) throw new Error(`GitHub answered ${String(response.status)} to ${path}.`);
    return response.json();
  };
}
