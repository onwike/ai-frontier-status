import { existsSync } from "node:fs";
import { copyFile, readFile, rm, writeFile } from "node:fs/promises";
import { relative } from "node:path";
import { build } from "esbuild";
import type { LookName } from "../src/pages/copy.ts";
import type { BuildReport } from "../src/pages/engineering-data.ts";
import { git } from "./gates/git.ts";

/** The files that a browser loads with a page, by the name of its look. */
type Parts = Readonly<Record<string, Record<string, string>>>;

/** Each look with the font of its headings. */
const FONTS: Readonly<Record<LookName, string>> = {
  chart: "node_modules/@fontsource-variable/chivo/files/chivo-latin-wght-normal.woff2",
  orbit: "node_modules/@fontsource/instrument-serif/files/instrument-serif-latin-400-normal.woff2",
};

const SITE: Parts = Object.fromEntries(
  Object.entries(FONTS).map(([look, font]) => [
    look,
    {
      style: `src/looks/${look}/style.css`,
      engineering: `src/looks/${look}/engineering.css`,
      font,
      icon: `src/looks/${look}/icon.svg`,
      script: `src/site/browser/${look}.ts`,
    },
  ]),
);
const ADMIN: Parts = {
  console: {
    style: "src/looks/orbit/console.css",
    font: FONTS.orbit,
    icon: "src/looks/orbit/icon.svg",
    script: "src/site/browser/console.ts",
  },
};

/** The assets never change under their names, because each name comes from the content. */
const HEADERS = `/assets/*
  Cache-Control: public, max-age=31536000, immutable
  X-Content-Type-Options: nosniff
`;

/** Writes the assets of every look of the public site, with the report of this commit when there is one. */
export async function buildSite(folder: string, report?: string): Promise<void> {
  await buildAssets(folder, SITE);
  await writeFile(`${folder}/_headers`, HEADERS);
  if (report === undefined || !existsSync(report)) return;
  const { commit } = JSON.parse(await readFile(report, "utf8")) as BuildReport;
  const head = git(".", ["rev-parse", "HEAD"]).toString().trim();
  if (commit !== head) throw new Error(`${report} is about commit ${commit}, and this is ${head}.`);
  await copyFile(report, `${folder}/build.json`);
}

/** Writes the assets of the operations console. */
export const buildAdmin = (folder: string): Promise<void> => buildAssets(folder, ADMIN);

/** Writes assets, and the list that tells a Worker their addresses. */
async function buildAssets(folder: string, parts: Parts): Promise<void> {
  await rm(folder, { recursive: true, force: true });
  const { metafile } = await build({
    entryPoints: Object.values(parts).flatMap((files) => Object.values(files)),
    outdir: `${folder}/assets`,
    entryNames: "[hash]",
    assetNames: "[hash]",
    bundle: true,
    minify: true,
    metafile: true,
    format: "iife",
    target: ["es2023", "chrome123", "firefox121", "safari17.5"],
    loader: { ".woff": "copy", ".woff2": "copy", ".svg": "copy" },
    logLevel: "warning",
  });
  const addresses = new Map(
    Object.entries(metafile.outputs).flatMap(([path, { entryPoint }]) =>
      entryPoint === undefined ? [] : [[entryPoint, `/${relative(folder, path)}`]],
    ),
  );
  const list = Object.fromEntries(
    Object.entries(parts).map(([look, files]) => [
      look,
      Object.fromEntries(Object.entries(files).map(([name, file]) => [name, addresses.get(file)])),
    ]),
  );
  await writeFile(`${folder}/assets.json`, JSON.stringify(list));
}
