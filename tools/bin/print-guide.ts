import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { GUIDE, guidePage, PDF, stampOf } from "../guide-pdf.ts";

const root = join(import.meta.dirname, "../..");
const FONTS = { Chivo: "chivo", "Chivo Mono": "chivo-mono" };

const faces = await Promise.all(
  Object.entries(FONTS).map(async ([family, name]) => {
    const file = `node_modules/@fontsource-variable/${name}/files/${name}-latin-wght-normal.woff2`;
    const font = await readFile(join(root, file), "base64");
    return `@font-face { font-family: "${family}"; font-weight: 100 900; src: url(data:font/woff2;base64,${font}); }`;
  }),
);
const style = await readFile(join(import.meta.dirname, "../guide.css"), "utf8");
const guide = await readFile(join(root, GUIDE), "utf8");

const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage();
await page.setContent(guidePage(guide, [...faces, style].join("\n")));
await page.evaluate("document.fonts.ready");
const pdf = await page.pdf({ preferCSSPageSize: true, tagged: true, outline: true });
await browser.close();
await writeFile(join(root, PDF), Buffer.concat([pdf, Buffer.from(stampOf(guide))]));
