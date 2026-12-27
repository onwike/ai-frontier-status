import { unstable_readConfig as readConfig } from "wrangler";
import { openAddresses } from "../deploy-check.ts";

const open = ["", "preview"].flatMap((env) => {
  const read = (name: string) => readConfig({ config: `wrangler.${name}.jsonc`, env });
  const lines = openAddresses(read("admin"), read("collector"));
  return lines.map((line) => `${env || "production"}: ${line}`);
});
for (const line of open) console.log(line);
if (open.length === 0) console.log("Deploy check: clean.");
process.exitCode = open.length === 0 ? 0 : 1;
