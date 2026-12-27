import { commits, type Commit } from "./git.ts";
import { readPullRequest, type PullRequestText } from "./pull-request.ts";

const NOREPLY = /^[^@\s]+@users\.noreply\.github\.com$/i;
/** GitHub is the committer of a merge made with its own merge button. */
const GITHUB_MERGE = "noreply@github.com";

/** Commits and pull requests carry no co-author line and no "Generated with" footer. */
const CREDITS = [/^\s*(?:co-authored|generated)-by:/im, /^[\W_]*Generated (?:[Ww]ith|[Bb]y)\b/m];
const CREDIT_PROBLEM = 'carries a co-author line or a "Generated with" footer.';
const hasCredit = (text: string): boolean => CREDITS.some((line) => line.test(text));

export function commitProblems(commit: Commit): string[] {
  const id = commit.id.slice(0, 7);
  const problems: string[] = [];
  if (!NOREPLY.test(commit.authorEmail)) {
    problems.push(`Commit ${id}: the author's address isn't a GitHub noreply address.`);
  }
  if (!NOREPLY.test(commit.committerEmail) && commit.committerEmail !== GITHUB_MERGE) {
    problems.push(`Commit ${id}: the committer's address isn't a GitHub noreply address.`);
  }
  if (hasCredit(commit.message)) problems.push(`Commit ${id}: the message ${CREDIT_PROBLEM}`);
  return problems;
}

export function pullRequestProblems(pullRequest: PullRequestText | undefined): string[] {
  if (pullRequest === undefined) return [];
  return [
    ...(hasCredit(pullRequest.title) ? [`The pull request title ${CREDIT_PROBLEM}`] : []),
    ...(hasCredit(pullRequest.body) ? [`The pull request description ${CREDIT_PROBLEM}`] : []),
  ];
}

/** Checks every commit that leads to the current one, and the pull request that carries them. */
export function runCommitCheck(repo: string, pullRequestPath?: string): string[] {
  return [
    ...commits(repo, ["HEAD"]).flatMap(commitProblems),
    ...pullRequestProblems(readPullRequest(pullRequestPath)),
  ];
}
