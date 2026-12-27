import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";
import { buildAdmin, buildSite } from "../tools/build-site.ts";
import { git } from "../tools/gates/git.ts";

let folder = "";
beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), "site-"));
  await buildSite(folder);
});
afterAll(() => rm(folder, { recursive: true, force: true }));

const listIn = async (place: string) =>
  JSON.parse(await readFile(join(place, "assets.json"), "utf8")) as Record<
    string,
    Record<string, string>
  >;

test("the list gives each part of a look an address that comes from its content", async () => {
  const list = await listIn(folder);
  expect(Object.keys(list)).toEqual(["chart", "orbit"]);
  const addresses = Object.values(list).flatMap(Object.values) as string[];
  const files = await readdir(join(folder, "assets"));
  for (const address of addresses) {
    expect(address).toMatch(/^\/assets\/[A-Z0-9]{8}\.(css|woff2|svg|js)$/);
    expect(files).toContain(address.slice("/assets/".length));
  }
});

test("the font that the list names is one of the look's stylesheet", async () => {
  const list = JSON.parse(await readFile(join(folder, "assets.json"), "utf8")) as Record<
    string,
    { style: string; font: string }
  >;
  for (const { style, font } of Object.values(list)) {
    const text = await readFile(join(folder, style), "utf8");
    expect(text).toContain(font.replace("/assets/", "./"));
  }
});

test("each look brings its own fonts and asks no other site for anything", async () => {
  const files = await readdir(join(folder, "assets"));
  for (const { style = "", engineering = "" } of Object.values(await listIn(folder))) {
    const text = await readFile(join(folder, style), "utf8");
    const fonts = [...text.matchAll(/url\("?\.\/([A-Z0-9]+\.woff2?)"?\)/g)].map(([, name]) => name);
    expect(fonts.length).toBeGreaterThan(0);
    for (const font of fonts) expect(files).toContain(font);
    expect(text + (await readFile(join(folder, engineering), "utf8"))).not.toMatch(/https?:/);
  }
});

test("the styles of the engineering page have a file of their own in each look", async () => {
  for (const { style = "", engineering = "" } of Object.values(await listIn(folder))) {
    expect(await readFile(join(folder, style), "utf8")).not.toContain(".timing");
    expect(await readFile(join(folder, engineering), "utf8")).toContain(".timing");
  }
});

test("a browser may keep the assets for good", async () => {
  expect(await readFile(join(folder, "_headers"), "utf8")).toContain("immutable");
});

test("the console has files of its own, and none of them goes to the public site", async () => {
  const admin = await mkdtemp(join(tmpdir(), "admin-"));
  await buildAdmin(admin);
  const list = await listIn(admin);
  expect(Object.keys(list)).toEqual(["console"]);
  const names = Object.values(list.console ?? {}).map((address) =>
    address.slice("/assets/".length),
  );
  expect(names.map((name) => name.split(".")[1])).toEqual(["css", "woff2", "svg", "js"]);
  const ofSite = await readdir(join(folder, "assets"));
  const [style = "", , , script = ""] = names;
  expect(await readdir(join(admin, "assets"))).toEqual(expect.arrayContaining(names));
  expect([style, script].filter((name) => ofSite.includes(name))).toEqual([]);
  await rm(admin, { recursive: true, force: true });
});

test("the report of this commit comes along when there is one, and any other stops the build", async () => {
  const place = await mkdtemp(join(tmpdir(), "site-"));
  const [site, report] = [join(place, "site"), join(place, "build.json")];
  await buildSite(site, report);
  expect(await readdir(site)).not.toContain("build.json");
  const own = JSON.stringify({ commit: git(".", ["rev-parse", "HEAD"]).toString().trim() });
  await writeFile(report, own);
  await buildSite(site, report);
  expect(await readFile(join(site, "build.json"), "utf8")).toBe(own);
  await writeFile(report, '{"commit":"1a2b3c4"}');
  await expect(buildSite(site, report)).rejects.toThrow("is about commit 1a2b3c4");
  await rm(place, { recursive: true, force: true });
});
