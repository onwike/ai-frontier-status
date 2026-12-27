import { rm, writeFile } from "node:fs/promises";
import { relative } from "node:path";
import { build } from "esbuild";

/** The parts of a look that a browser loads. */
const PARTS = {
  style: (look: string) => `src/looks/${look}/style.css`,
  icon: (look: string) => `src/looks/${look}/icon.svg`,
  script: (look: string) => `src/site/browser/${look}.ts`,
};
const LOOKS = ["chart"];

/** The assets never change under their names, because each name comes from the content. */
const HEADERS = `/assets/*
  Cache-Control: public, max-age=31536000, immutable
  X-Content-Type-Options: nosniff
`;

/** Writes the assets of every look, and the list that tells the Worker their addresses. */
export async function buildSite(folder: string): Promise<void> {
  await rm(folder, { recursive: true, force: true });
  const { metafile } = await build({
    entryPoints: LOOKS.flatMap((look) => Object.values(PARTS).map((part) => part(look))),
    outdir: `${folder}/assets`,
    entryNames: "[hash]",
    assetNames: "[hash]",
    bundle: true,
    minify: true,
    metafile: true,
    format: "iife",
    target: ["es2023", "chrome123", "firefox120", "safari17.5"],
    loader: { ".woff2": "file", ".svg": "copy" },
    logLevel: "warning",
  });
  const addresses = new Map(
    Object.entries(metafile.outputs).flatMap(([path, { entryPoint }]) =>
      entryPoint === undefined ? [] : [[entryPoint, `/${relative(folder, path)}`]],
    ),
  );
  const list = Object.fromEntries(
    LOOKS.map((look) => [
      look,
      Object.fromEntries(
        Object.entries(PARTS).map(([name, part]) => [name, addresses.get(part(look))]),
      ),
    ]),
  );
  await writeFile(`${folder}/assets.json`, JSON.stringify(list));
  await writeFile(`${folder}/_headers`, HEADERS);
}
