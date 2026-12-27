/** Serves the site with sample data: node tests/browser/preview.ts [scenario] [port] */
import { buildSite } from "../../tools/build-site.ts";
import { scenarios } from "../pages/scenarios.ts";
import { serveSite } from "./server.ts";

const [, , name = "cascade", port = "8788"] = process.argv;
const make = scenarios[name];
if (make === undefined) throw new Error(`The scenarios are ${Object.keys(scenarios).join(", ")}.`);
await buildSite("dist/site");
const { url } = await serveSite("dist/site", { data: make(new Date()) }, Number(port));
console.log(`${name}: ${url}`);
