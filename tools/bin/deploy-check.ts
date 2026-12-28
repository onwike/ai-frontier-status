import { unstable_readConfig as readConfig } from "wrangler";
import { openAddresses, unsharedStorage } from "../deploy-check.ts";

// A deploy names its environment, and production is the empty name.
const target = process.argv[2] ?? "preview";
const environments = ["", "preview"];
const faults = environments.flatMap((env) => {
  const read = (name: string) => readConfig({ config: `wrangler.${name}.jsonc`, env });
  const workers = { site: read("site"), admin: read("admin"), collector: read("collector") };
  const lines = [
    ...openAddresses(workers.admin, workers.collector),
    ...(env === target ? unsharedStorage(workers) : []),
  ];
  return lines.map((line) => `${env || "production"}: ${line}`);
});
if (!environments.includes(target)) faults.push(`No environment has the name ${target}.`);
for (const line of faults) console.log(line);
if (faults.length === 0) console.log("Deploy check: clean.");
process.exitCode = faults.length === 0 ? 0 : 1;
