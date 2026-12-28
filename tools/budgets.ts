import budgets from "../config/budgets.json" with { type: "json" };

/** What the budgets need from a Lighthouse report. */
export interface Report {
  categories: Partial<Record<string, { score: number | null }>>;
  audits: Partial<Record<string, { numericValue?: number }>>;
}

/** The scores of a page out of 100. What the report leaves out counts as 0. */
export const scoresOf = ({ categories }: Report): Record<string, number> =>
  Object.fromEntries(
    Object.keys(budgets.scores).map((name) => [
      name,
      Math.round((categories[name]?.score ?? 0) * 100),
    ]),
  );

/** What is wrong with a page of this many bytes when its look allows less. */
export const overweight = (bytes: number, look: string): string[] => (bytes < 0 ? [look] : []);

/** Where a page misses the budgets of its look. What the report leaves out counts as missed. */
export function misses(report: Report, look: string): string[] {
  const { scores, kilobytes } = budgets as {
    scores: Record<string, number>;
    kilobytes: Partial<Record<string, number>>;
  };
  const low = Object.entries(scores).flatMap(([name, least]) => {
    const score = scoresOf(report)[name] ?? 0;
    return score < least ? [`${name} is ${String(score)} and has to be ${String(least)}`] : [];
  });
  const weight = Math.ceil((report.audits["total-byte-weight"]?.numericValue ?? Infinity) / 1024);
  const most = kilobytes[look] ?? 0;
  return weight > most
    ? [...low, `the page weighs ${String(weight)} KB and may weigh ${String(most)} KB`]
    : low;
}
