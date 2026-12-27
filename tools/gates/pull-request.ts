import { readFileSync } from "node:fs";

export interface PullRequestText {
  title: string;
  body: string;
}

/** Reads the title and body from GitHub's event file or from its pull request API, as text only. */
export function readPullRequest(path: string | undefined): PullRequestText | undefined {
  if (path === undefined) return undefined;
  const file = JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;
  const pull = (file["pull_request"] ?? file) as { title?: unknown; body?: unknown };
  if (typeof pull.title !== "string") return undefined;
  return { title: pull.title, body: typeof pull.body === "string" ? pull.body : "" };
}
