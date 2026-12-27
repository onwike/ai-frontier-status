import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { onTestFinished } from "vitest";

export const NOREPLY = "1+builder@users.noreply.github.com";

interface CommitOptions {
  message?: string;
  authorEmail?: string;
  committerEmail?: string;
  remove?: string[];
  date?: string;
}

export interface TestRepository {
  path: string;
  git: (...args: string[]) => string;
  commit: (files: Record<string, string>, options?: CommitOptions) => string;
}

/** A throwaway repository on disk that the test removes when it ends. */
export function testRepository(): TestRepository {
  const path = mkdtempSync(join(tmpdir(), "gate-"));
  onTestFinished(() => {
    rmSync(path, { recursive: true, force: true });
  });
  const run = (args: string[], env: Record<string, string> = {}): string => {
    const settings = ["-c", "commit.gpgsign=false", "-c", "tag.gpgsign=false"];
    const result = spawnSync("git", ["-C", path, ...settings, ...args], {
      encoding: "utf8",
      env: { PATH: process.env["PATH"] ?? "", HOME: path, ...identity(NOREPLY, NOREPLY), ...env },
    });
    if (result.status !== 0) throw new Error(result.stderr);
    return result.stdout.trim();
  };
  run(["init", "--quiet", "--initial-branch=dev"]);
  return {
    path,
    git: (...args) => run(args),
    commit: (files, options = {}) => {
      for (const [name, text] of Object.entries(files)) {
        mkdirSync(dirname(join(path, name)), { recursive: true });
        writeFileSync(join(path, name), text);
      }
      for (const name of options.remove ?? []) rmSync(join(path, name));
      run(["add", "--all"]);
      run(["commit", "--quiet", "--allow-empty", "--message", options.message ?? "Change files"], {
        ...identity(options.authorEmail ?? NOREPLY, options.committerEmail ?? NOREPLY),
        ...(options.date !== undefined && { GIT_COMMITTER_DATE: options.date }),
      });
      return run(["rev-parse", "--short=7", "HEAD"]);
    },
  };
}

function identity(authorEmail: string, committerEmail: string): Record<string, string> {
  return {
    GIT_AUTHOR_NAME: "Builder",
    GIT_AUTHOR_EMAIL: authorEmail,
    GIT_COMMITTER_NAME: "Builder",
    GIT_COMMITTER_EMAIL: committerEmail,
  };
}
