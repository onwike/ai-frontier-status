import { readdirSync } from "node:fs";
import {
  unstable_convertConfigBindingsToStartWorkerBindings as bindingsIn,
  unstable_readConfig as readConfig,
  type Unstable_Config as Config,
} from "wrangler";

/** The parts of the board that have a Wrangler file, such as "collector". */
export const PARTS = readdirSync(".").flatMap(
  (name) => /^wrangler\.(\w+)\.jsonc$/.exec(name)?.[1] ?? [],
);

/** What the documents call each part. */
export const NAMES: Readonly<Record<string, string>> = {
  admin: "Console",
  collector: "Collector",
  site: "Public site",
};

export const fileOf = (part: string): string => `wrangler.${part}.jsonc`;

/** What the Wrangler file of a part says about production, or about another environment. */
export const workerOf = (part: string, env = ""): Config =>
  readConfig({ config: fileOf(part), env });

/** What a binding opens, in the words of the documents. */
export const KINDS: Readonly<Record<string, string>> = {
  ai: "Workers AI",
  analytics: "Workers Logs",
  d1: "D1",
  kv_namespace: "KV",
  r2_bucket: "R2",
};
/** Bindings to something that comes with the Worker itself. */
const OWN = ["assets", "json", "plain_text", "version_metadata"];

/** The bindings of a part with what each one opens: a storage, a service, or another Worker. */
export function bindingsOf(part: string): [name: string, target: string][] {
  return Object.entries(bindingsIn(workerOf(part)) ?? {}).flatMap(([name, binding]) => {
    if (OWN.includes(binding.type)) return [];
    const target = binding.type === "service" ? binding.service : KINDS[binding.type];
    return [[name, target ?? binding.type]];
  });
}
