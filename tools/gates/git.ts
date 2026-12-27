import { spawnSync } from "node:child_process";

const MAX_OUTPUT_BYTES = 1024 ** 3;

export function git(repo: string, args: string[], input?: string): Buffer {
  const result = spawnSync("git", ["-C", repo, ...args], { input, maxBuffer: MAX_OUTPUT_BYTES });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`git ${args[0] ?? ""} failed: ${result.stderr.toString("utf8").trim()}`);
  }
  return result.stdout;
}

export interface Commit {
  id: string;
  authorName: string;
  authorEmail: string;
  committerName: string;
  committerEmail: string;
  message: string;
}

export function commits(repo: string, revisions: string[]): Commit[] {
  const format = ["%H", "%an", "%ae", "%cn", "%ce", "%B"].join("%x00") + "%x00%x01%x00";
  return git(repo, ["log", `--format=${format}`, ...revisions])
    .toString("utf8")
    .split("\0\u0001\0")
    .filter((record) => record.trim() !== "")
    .map((record) => {
      const [
        id = "",
        authorName = "",
        authorEmail = "",
        committerName = "",
        committerEmail = "",
        message = "",
      ] = record.replace(/^\n/, "").split("\0");
      return { id, authorName, authorEmail, committerName, committerEmail, message };
    });
}
