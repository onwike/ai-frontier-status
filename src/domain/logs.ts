/** What a Worker logged in the same words, whatever the numbers, times and ids in them. */
export interface Finding {
  worker: string;
  level: "warning" | "error";
  /** The words with a sign for each number, time and id. */
  pattern: string;
  /** The words of the latest entry. */
  message: string;
  firstAt: string;
  lastAt: string;
  count: number;
}

export const readFindings: (rows: unknown) => Finding[] = () => [];
