import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, test } from "vitest";
import { parse } from "yaml";
import { inWords } from "../../src/domain/posture.ts";
import { COPY } from "../../src/pages/copy.ts";
import { ownerIn } from "../../src/site/owner.ts";
import { commitProblems } from "../../tools/gates/commit-check.ts";
import { expectedProtection } from "../../tools/protection/github.ts";
import { blocksOf, commandsIn, deadLinks, matches, read } from "./markdown.ts";
import { bindingsOf, fileOf, NAMES, PARTS, workerOf } from "./workers.ts";
import { optionsIn } from "./wrangler-command.ts";

const PATH = "docs/deployment.md";
const GUIDE = read(PATH);
const STEPS = GUIDE.split(/\n(?=\d+\. )/);
const COMMANDS = commandsIn(GUIDE);
const ALL_COMMANDS = COMMANDS.join("\n");
const { rulesets, environments } = expectedProtection();

const code = (text = "") => `\`${text}\``;
const sorted = (names: Iterable<string>) => [...new Set(names)].toSorted();

/** The environments as Wrangler names them. Production is the top level of each file. */
const ENVIRONMENTS = ["", "preview"];
const optionsFor = (part: string, env = "") =>
  `--config ${fileOf(part)} ${env === "" ? '--env=""' : `--env ${env}`}`;
const deployOf = (part: string, env?: string) => `npx wrangler deploy ${optionsFor(part, env)}`;
const storing = (name: string, part: string, env?: string) =>
  `npx wrangler secret put ${name} ${optionsFor(part, env)}`;

/** The variables that hold an address, each with its part. */
const ADDRESSES = PARTS.flatMap((part) =>
  Object.entries(workerOf(part).vars).flatMap(([name, value]) =>
    typeof value === "string" && value.startsWith("https://") ? [{ part, name }] : [],
  ),
);

/** The keys that the collector can do without, as its code names them. */
const OPTIONAL_KEYS = ["bills", "real-requests"].flatMap((name) =>
  matches(read(`src/collector/${name}.ts`), /"([A-Z_]+_(?:ID|KEY|TOKEN))"/g),
);

/** The settings that the site can do without. */
const OPTIONAL_SETTINGS = matches(read("src/site/index.ts"), /^ {2}([A-Z_]+)\?: string;/gm);

/** What the workflows read from GitHub's settings, with the commands that store it where a job looks. */
const SETTINGS = readdirSync(".github/workflows").flatMap((file) => {
  const { jobs } = parse(read(`.github/workflows/${file}`)) as { jobs: Record<string, object> };
  return Object.values(jobs).flatMap((job) => {
    const places = "environment" in job ? environments.map(({ name }) => ` --env ${name}`) : [""];
    return Array.from(
      JSON.stringify(job).matchAll(/\b(secret|var)s\.([A-Z_]+)/g),
      ([, kind, name = ""]) => ({
        name,
        commands: places.map(
          (place) => `gh ${kind === "var" ? "variable" : "secret"} set ${name}${place}`,
        ),
      }),
    );
  });
});

test("every Worker is in the table with its part, its file and its bindings", () => {
  const rows = GUIDE.split("\n").flatMap((line) => {
    const [, part = "", name = "", file = "", bindings = ""] = line
      .split("|")
      .map((cell) => cell.trim());
    return file.startsWith("`wrangler.")
      ? [[part, name, file, ...bindings.split(", ").toSorted()]]
      : [];
  });
  const configured = PARTS.map((part) => [
    NAMES[part],
    code(workerOf(part).name),
    code(fileOf(part)),
    ...bindingsOf(part)
      .map(([name, target]) => `${code(name)} (${target.includes("-") ? code(target) : target})`)
      .toSorted(),
  ]);
  expect(rows.toSorted()).toEqual(configured.toSorted());
});

test("every binding, address, secret and variable is in the guide, and no other", () => {
  const words = COMMANDS.filter((command) => /^(?:gh|npx wrangler) /.test(command)).flatMap(
    (command) => command.replace(/"[^"]*"/g, "").split(" "),
  );
  const written = [
    ...matches(GUIDE, /`([A-Z][A-Z_]+)`/g),
    ...words.filter((word) => /^[A-Z][A-Z_]+$/.test(word)),
  ];
  const configured = [
    ...PARTS.flatMap((part) => bindingsOf(part).map(([name]) => name)),
    ...PARTS.flatMap((part) => workerOf(part).secrets?.required ?? []),
    ...[...ADDRESSES, ...SETTINGS].map(({ name }) => name),
    ...OPTIONAL_KEYS,
    ...OPTIONAL_SETTINGS,
  ];
  expect(sorted(written)).toEqual(sorted(configured));
});

describe.each(ENVIRONMENTS)('with --env="%s"', (env) => {
  test.each(PARTS)("everything that the %s needs comes before its deploy", (part) => {
    const { d1_databases, r2_buckets, kv_namespaces, secrets, services = [] } = workerOf(part, env);
    const needed = [
      ...d1_databases.flatMap(({ binding, database_name = "", migrations_dir }) => [
        `npx wrangler d1 create ${database_name}`,
        ...(migrations_dir === undefined
          ? []
          : [`npx wrangler d1 migrations apply ${binding} --remote ${optionsFor(part, env)}`]),
      ]),
      ...r2_buckets.map(({ bucket_name = "" }) => `npx wrangler r2 bucket create ${bucket_name}`),
      ...kv_namespaces.map((): unknown =>
        expect.stringMatching(new RegExp(`^npx wrangler kv namespace create [\\w-]+${env}$`)),
      ),
      ...(secrets?.required ?? []).map((name) => storing(name, part, env)),
      ...PARTS.filter((other) =>
        services.some(({ service }) => service === workerOf(other, env).name),
      ).map((other) => deployOf(other, env)),
    ];
    expect(COMMANDS).toContain(deployOf(part, env));
    expect(COMMANDS.slice(0, COMMANDS.indexOf(deployOf(part, env)))).toEqual(
      expect.arrayContaining(needed),
    );
  });

  test("the site's address goes into each file that uses it, and to the smoke test", () => {
    const address = `https://${String(workerOf("site", env).name)}.YOUR-SUBDOMAIN.workers.dev`;
    const step = STEPS.find((text) => text.includes(`${code(address)}, beside`)) ?? "";
    for (const { part, name } of ADDRESSES)
      expect(step).toContain(`${code(name)} in ${code(fileOf(part))}`);
    expect(COMMANDS.slice(COMMANDS.indexOf(deployOf("site", env)))).toContain(
      `node tools/bin/smoke-test.ts ${address}`,
    );
  });
});

test("the Worker that the site calls comes before each deploy of the site", () => {
  const calledIn = (env: string) =>
    (workerOf("site", env).services ?? []).map(({ service }) => service);
  expect(matches(GUIDE, /A Worker named `([\w-]+)`/g)).toEqual(calledIn(""));
  expect(matches(GUIDE, /(lists `[\w-]+`|npx wrangler deploy --config wrangler\.site.+)/g)).toEqual(
    ENVIRONMENTS.flatMap((env) => [
      ...calledIn(env).map((service) => `lists ${code(service)}`),
      deployOf("site", env),
    ]),
  );
});

test("each secret goes to the parts that require it, and to no other", () => {
  const optional = [
    ...OPTIONAL_KEYS.map((name) => storing(name, "collector")),
    ...OPTIONAL_SETTINGS.map((name) => storing(name, "site")),
  ];
  const stored = COMMANDS.filter(
    (command) => command.startsWith("npx wrangler secret put ") && !optional.includes(command),
  );
  const required = ENVIRONMENTS.flatMap((env) =>
    PARTS.flatMap((part) =>
      (workerOf(part, env).secrets?.required ?? []).map((name) => storing(name, part, env)),
    ),
  );
  expect(stored.toSorted()).toEqual(required.toSorted());
});

test.each(COMMANDS.filter((command) => command.startsWith("npx wrangler ")))(
  "Wrangler knows %s",
  (command) => {
    const { config, env } = optionsIn(command);
    expect([undefined, ...PARTS.map(fileOf)]).toContain(config);
    if (config === undefined) expect(env).toBeUndefined();
    else expect(ENVIRONMENTS).toContain(env);
  },
);

test("the query of the jobs fits the tables", () => {
  const database = new DatabaseSync(":memory:");
  for (const file of readdirSync("migrations").toSorted())
    database.exec(read(`migrations/${file}`));
  const [query = ""] = matches(ALL_COMMANDS, /--command "([^"]+)"/g);
  expect(database.prepare(query).all()).toEqual([]);
});

test.each(PARTS)("the number of schedules is what the deploy of the %s prints", (part) => {
  const { crons = [] } = workerOf(part).triggers;
  const [, after = ""] = GUIDE.split(deployOf(part));
  const [outcome = ""] = after.split(/\n\d+\. /);
  expect(matches(outcome, /(\w+) lines? that starts? with `schedule:`/g)).toEqual(
    crons.length > 0 ? [inWords(crons.length)] : [],
  );
});

test("the names of preview end as in the guide", () => {
  const namesIn = (env: string) =>
    PARTS.map((part) => workerOf(part, env)).flatMap((worker) => [
      worker.name,
      ...worker.d1_databases.map(({ database_name }) => database_name),
      ...worker.r2_buckets.map(({ bucket_name }) => bucket_name),
      ...(worker.services ?? []).map(({ service }) => service),
    ]);
  const [ending = ""] = matches(GUIDE, /names end in `([\w-]+)`/g);
  expect(namesIn("preview")).toEqual(namesIn("").map((name) => `${String(name)}${ending}`));
});

test("Access lets one address in before the first deploy of the console", () => {
  const [before = ""] = GUIDE.split(deployOf("admin"));
  expect(before).toMatch(/selector \*\*Emails\*\*[\s\S]+\*\*Apply Access\*\*/);
});

test("the key for the messages has the form that the console reads, in a file for its owner alone", async () => {
  const home = mkdtempSync(join(tmpdir(), "guide-"));
  try {
    const block = blocksOf(GUIDE, "sh").find((commands) => commands.includes("openssl")) ?? "";
    const printing = block.replace(/npx wrangler secret put .+/, "cat");
    const key = execFileSync("sh", ["-c", printing], {
      encoding: "utf8",
      env: { ...process.env, HOME: home },
      stdio: ["ignore", "pipe", "ignore"],
    });
    const rsa = { name: "RSA-OAEP", hash: "SHA-256" };
    await crypto.subtle.importKey("pkcs8", Buffer.from(key, "base64"), rsa, false, ["unwrapKey"]);
    expect(statSync(join(home, "submissions.pem")).mode & 0o777).toBe(0o600);
  } finally {
    rmSync(home, { recursive: true });
  }
}, 30_000);

test("the quoted names and words are those that the code prints", () => {
  const [rows = ""] = matches(GUIDE, /In the rows (.+), you'll see a time/g);
  const jobs = matches(rows, /`(\w+)`/g);
  expect(jobs.length).toBeGreaterThan(0);
  for (const job of jobs)
    expect(read("src/collector/jobs.ts")).toMatch(new RegExp(`\\b${job}(?:: \\d|")`));
  const [prefix = ""] = matches(read("src/collector/mail.ts"), /ALARM_PREFIX = "(.+)"/g);
  expect(GUIDE).toContain(code(`${prefix}test`));
  expect(GUIDE).toContain(code(COPY.engineering.flow.succeeded));
});

test("each value that the workflows read goes where they read it", () => {
  const stored = matches(ALL_COMMANDS, /(gh (?:secret|variable) set \w+(?: --env \w+)?)/g);
  expect(sorted(stored)).toEqual(sorted(SETTINGS.flatMap(({ commands }) => commands)));
});

test("deploys go on between the first push and the pull requests", () => {
  const text = read(".github/workflows/deploy.yml");
  const { on } = parse(text) as { on: { push: { branches: string[] } } };
  const [value = ""] = matches(text, /vars\.DEPLOYS == '(\w+)'/g);
  const { branches } = on.push;
  const steps = /(git push origin HEAD.+|gh variable set DEPLOYS.+|gh pr create --base \w+)/g;
  expect(matches(ALL_COMMANDS, steps)).toEqual([
    `git push origin ${branches.map((branch) => `HEAD:${branch}`).join(" ")}`,
    `gh variable set DEPLOYS --body ${value}`,
    ...branches.map((branch) => `gh pr create --base ${branch}`),
  ]);
});

test("the guide's commit passes the lint and Gates, and so do GitHub's merges", () => {
  const [email = ""] = matches(ALL_COMMANDS, /git config user\.email (\S+)/g);
  const [message = ""] = matches(ALL_COMMANDS, /git commit .*"([^"]+)"/g);
  const author = { authorName: "", authorEmail: email, committerName: "", committerEmail: email };
  expect(commitProblems({ id: "", ...author, message })).toEqual([]);
  expect(GUIDE.split("git push ")[0]).toContain("**Keep my email addresses private**");
  const { scripts } = JSON.parse(read("package.json")) as { scripts: { lint: string } };
  const [check = ""] = matches(scripts.lint, /(prettier --check .+)/g);
  expect(ALL_COMMANDS).toContain(`npx ${check.replace("--check", "--write")}\ngit commit `);
});

test("every ruleset is in the guide, and each file that a command reads is there", () => {
  const files = matches(ALL_COMMANDS, /((?:\.github|tools)\/[\w./-]+)/g);
  expect(files.filter((file) => !existsSync(file))).toEqual([]);
  expect(files.filter((file) => file.includes("ruleset-"))).toHaveLength(rulesets.length);
});

test.each(environments)(
  "one step creates $name for its branch",
  ({ name, branches, reviewers }) => {
    const step = STEPS.find((text) => new RegExp(`create \`${name}\``, "i").test(text)) ?? "";
    expect(matches(step, /rule for `(\w+)`/g)).toEqual(branches);
    expect(GUIDE.includes(`the reviewer of ${code(name)}`)).toBe(reviewers.length > 0);
  },
);

test("the keys that other services give out are in the steps for renewing", () => {
  const [, after = ""] = GUIDE.split("\n## Renewing a key or a token\n");
  const [renewing = ""] = after.split("\n## ");
  const stored = matches(ALL_COMMANDS, /secret (?:put|set) (\w+_(?:KEY|TOKEN))/g);
  const others = ["SUBMISSIONS_PRIVATE_KEY", ...OPTIONAL_KEYS];
  expect(sorted(matches(renewing, /`(\w+)`/g))).toEqual(
    sorted(stored.filter((name) => !others.includes(name))),
  );
});

test("each optional key leads to a page", () => {
  expect(OPTIONAL_KEYS.filter((name) => !GUIDE.includes(`[${code(name)}](https://`))).toEqual([]);
});

test("the site reads the owner's details as written in the guide", () => {
  const [before = ""] = GUIDE.split(storing("OWNER", "site"));
  const [, details = ""] = before.split("who runs the board");
  const [example = ""] = matches(details, /`(\{.+\})`/g);
  expect(ownerIn(example)).toEqual(JSON.parse(example));
  const named = [...Object.keys(ownerIn(example)), ...matches(details, /`(\w+)`/g)];
  expect(sorted(named)).toEqual(sorted(matches(read("src/site/owner.ts"), /^ {2}\["(\w+)", /gm)));
});

test("the words in the guide are those of the board's own pages", () => {
  const { name, email, spending, switches } = COPY.console;
  const inConsole = [name, email.heading, email.sendTest, spending.limit];
  const onSite = [COPY.engineering.flow.name, COPY.about.name];
  for (const word of [...inConsole, switches["real-requests"].name, ...onSite])
    expect(GUIDE).toContain(`**${word}**`);
});

test("the steps count up from one", () => {
  const steps = matches(GUIDE, /^(\d+)\. /gm).map(Number);
  expect(steps.length).toBeGreaterThan(1);
  expect(steps).toEqual(steps.map((_, index) => index + 1));
});

test("every link leads to a file", () => {
  expect(deadLinks(PATH)).toEqual([]);
});
