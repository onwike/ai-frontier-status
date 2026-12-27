import { buildSite } from "../build-site.ts";
import { drawCards } from "../draw-cards.ts";

await buildSite("dist/site");
await drawCards("dist/site");
