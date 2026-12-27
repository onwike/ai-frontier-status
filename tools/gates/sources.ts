import { commits, git } from "./git.ts";
import type { PullRequestText } from "./pull-request.ts";

/** One piece of text the gates read, and where a reader finds it. */
export interface Source {
  where: string;
  text: string;
  /** Set for text that came from a file, so a finding can name its line. */
  file?: { path: string; blob: string };
}

/** Everything a clone of the repository holds: files in every commit, commits, tags, notes and refs. */
export function repositorySources(repo: string): Source[] {
  return [...nameSources(repo), ...fileSources(repo), ...commitSources(repo), ...refSources(repo)];
}

export function pullRequestSources(pullRequest: PullRequestText | undefined): Source[] {
  if (pullRequest === undefined) return [];
  return [
    { where: "the pull request title", text: pullRequest.title },
    { where: "the pull request description", text: pullRequest.body },
  ];
}

/** Every commit from the first one on, with what each merge changes. */
const HISTORY = ["log", "--all", "-m", "--topo-order", "--reverse"];

/** The first commit that holds this version of a file, for a finding that the current tree no longer shows. */
export function commitHolding(repo: string, blob: string): string {
  const args = [...HISTORY, "--format=%h", `--find-object=${blob}`, "HEAD"];
  return git(repo, args).toString("utf8").split("\n")[0] ?? "";
}

/** Every name that a file has had, each under the first commit that uses it. */
function nameSources(repo: string): Source[] {
  const output = git(repo, [...HISTORY, "--name-only", "-z", "--format=%x00%h", "HEAD"]);
  const commitOf = new Map<string, string>();
  for (const record of output.toString("utf8").split("\0\0")) {
    const [commit = "", ...names] = record.replace(/^\0/, "").replace("\0\n", "\0").split("\0");
    for (const name of names) if (!commitOf.has(name)) commitOf.set(name, commit);
  }
  return [...commitOf].map(([text, commit]) => ({
    where: `a file name in commit ${commit}`,
    text,
  }));
}

function fileSources(repo: string): Source[] {
  const objects = git(repo, ["rev-list", "--objects", "--all", "HEAD"])
    .toString("utf8")
    .split("\n")
    .filter((line) => line.includes(" "))
    .map((line) => ({
      id: line.slice(0, line.indexOf(" ")),
      path: line.slice(line.indexOf(" ") + 1),
    }));
  const contents = readBlobs(
    repo,
    objects.map((object) => object.id),
  );
  const sources: Source[] = [];
  for (const { id, path } of objects) {
    const text = contents.get(id);
    if (text !== undefined) sources.push({ where: path, text, file: { path, blob: id } });
  }
  return sources;
}

/** Reads many objects with one git process and keeps the ones that are files. */
function readBlobs(repo: string, ids: string[]): Map<string, string> {
  const output = git(repo, ["cat-file", "--batch"], ids.map((id) => `${id}\n`).join(""));
  const blobs = new Map<string, string>();
  let position = 0;
  while (position < output.length) {
    const headerEnd = output.indexOf("\n", position);
    const [id = "", type = "", size = ""] = output.toString("utf8", position, headerEnd).split(" ");
    const start = headerEnd + 1;
    const end = start + Number(size);
    if (type === "blob") blobs.set(id, output.toString("utf8", start, end));
    position = end + 1;
  }
  return blobs;
}

function commitSources(repo: string): Source[] {
  return commits(repo, ["--all", "HEAD"]).flatMap((commit) => {
    const where = `commit ${commit.id.slice(0, 7)}`;
    return [
      { where: `the message of ${where}`, text: commit.message },
      { where: `the author of ${where}`, text: `${commit.authorName}\n${commit.authorEmail}` },
      {
        where: `the committer of ${where}`,
        text: `${commit.committerName}\n${commit.committerEmail}`,
      },
    ];
  });
}

function refSources(repo: string): Source[] {
  const format =
    "%(refname)%00%(objectname:short)%00%(taggername)%00%(taggeremail)%00%(contents)%00%01%00";
  return git(repo, ["for-each-ref", `--format=${format}`])
    .toString("utf8")
    .split("\0\u0001\0")
    .filter((record) => record.trim() !== "")
    .flatMap((record) => {
      const [name = "", id = "", tagger = "", email = "", contents = ""] = record
        .replace(/^\n/, "")
        .split("\0");
      const isTag = name.startsWith("refs/tags/");
      return [
        { where: `the name of the ref at ${id}`, text: name },
        ...(isTag ? [{ where: `the tag at ${id}`, text: `${tagger}\n${email}\n${contents}` }] : []),
      ];
    });
}
