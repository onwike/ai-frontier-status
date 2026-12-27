import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { readmeFacts, renderReadme } from "../readme.ts";

const path = join(import.meta.dirname, "../../README.md");
writeFileSync(path, renderReadme(readFileSync(path, "utf8"), readmeFacts()));
