import { parseArgs } from "node:util";
import { experimental_getWranglerCommands as wranglerCommands } from "wrangler";

const { registry, globalFlags } = wranglerCommands();

/** Reads the options of a command that Wrangler itself knows, and throws at any other command. */
export function optionsIn(command: string): Partial<Record<string, string | boolean>> {
  const words = (command.match(/(?:"[^"]*"|\S)+/g) ?? []).map((word) => word.replaceAll('"', ""));
  let args = words.slice(words.indexOf("wrangler") + 1);
  let node = registry;
  for (let next = node.subtree.get(args[0] ?? ""); next; next = node.subtree.get(args[0] ?? "")) {
    node = next;
    args = args.slice(1);
  }
  const { definition } = node;
  if (definition?.type !== "command") throw new Error(`Wrangler doesn't know: ${command}`);
  const options = Object.entries({ ...globalFlags, ...definition.args }).map(
    ([name, { type }]) => [name, { type: type === "boolean" ? type : "string" }] as const,
  );
  const { positionals, values } = parseArgs({
    args,
    options: Object.fromEntries(options),
    allowPositionals: true,
  });
  const names = definition.positionalArgs ?? [];
  const needed = names.filter((name) => definition.args?.[name]?.demandOption === true);
  if (positionals.length < needed.length || positionals.length > names.length)
    throw new Error(`Wrangler takes ${names.join(" ")}: ${command}`);
  return values;
}
