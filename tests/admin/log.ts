import { vi } from "vitest";

/** Everything that goes to the log from now on, a text for each line. */
export function listen(): string[] {
  const lines: string[] = [];
  const read = (part: unknown) => (part instanceof Error ? String(part.stack) : String(part));
  for (const method of ["debug", "error", "info", "log", "trace", "warn"] as const) {
    vi.spyOn(console, method).mockImplementation((...parts: unknown[]) => {
      lines.push(parts.map(read).join(" "));
    });
  }
  return lines;
}
