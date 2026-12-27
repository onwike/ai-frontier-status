/**
 * Prints the list a gate reads, with one hash for each value typed or piped in before the first empty
 * line. What you type in a terminal stays hidden.
 */
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { fitsList, listEntry } from "../gates/hash-list.ts";

const silent = new Writable({
  write(_chunk, _encoding, done) {
    done();
  },
});
if (process.stdin.isTTY) {
  process.stderr.write(
    "Type one value to a line. Type a phone number without spaces, once with its country code and " +
      "once without it. Finish with an empty line.\n",
  );
}
const input = createInterface({
  input: process.stdin,
  output: silent,
  terminal: process.stdin.isTTY,
});
// Ctrl-C ends the command without a list.
input.on("SIGINT", () => process.exit(130));
const entries = new Set<string>();
for await (const line of input) {
  if (line.trim() === "") break;
  if (!fitsList(line)) {
    process.stderr.write("Not read. Type one email address, or one value of up to three words.\n");
    continue;
  }
  entries.add(listEntry(line));
  process.stderr.write(`${String(entries.size)} read\n`);
}
input.close();
process.stdout.write([...entries].map((entry) => `${entry}\n`).join(""));
