/** Serves the site with sample data: node tests/browser/preview.ts [scenario] [port] [look] */
import { buildSite } from "../../tools/build-site.ts";
import { build, records, spending } from "../pages/records.ts";
import { scenarios } from "../pages/scenarios.ts";
import { serveSite } from "./server.ts";

const [, , name = "cascade", port = "8788", look = "chart"] = process.argv;
const make = scenarios[name];
if (make === undefined) throw new Error(`The scenarios are ${Object.keys(scenarios).join(", ")}.`);
await buildSite("dist/site");
const now = new Date();
const content = {
  data: make(now),
  records: records(now),
  build: build(),
  spending: spending(now),
  settings: { look },
};
const { url } = await serveSite("dist/site", content, Number(port));
console.log(`${name}: ${url}`);
