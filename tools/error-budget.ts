import { isUpToDate } from "../src/domain/reliability.ts";
import type { Reliability } from "../src/pages/engineering-data.ts";

/** Pull requests with this label never wait. */
const LABEL = "reliability";

/** Why a pull request has to wait, or null when it may go in. A budget without current figures counts as spent. */
export async function reasonToWait(
  labels: readonly string[],
  read: () => Promise<unknown>,
  now: Date,
): Promise<string | null> {
  if (labels.includes(LABEL)) return null;
  const { computedAt = "", errorBudget } = ((await read()) ?? {}) as Partial<Reliability>;
  if (!isUpToDate(computedAt, now) || typeof errorBudget?.spent !== "boolean") {
    return `The live site has no current figures on its error budget. Until it has, a pull request needs the label "${LABEL}".`;
  }
  const { spent, used, allowed } = errorBudget;
  return spent
    ? `The error budget is spent: ${String(used)} late or missed polls of ${String(allowed)} allowed. Until it recovers, a pull request needs the label "${LABEL}".`
    : null;
}
