export type Trouble = "Degraded" | "Down";

/** How trouble went from a platform to the providers that depend on it. */
export interface Timeline {
  title: string;
  /** "1:10 PM to 1:20 PM" */
  range: string;
  line: string;
  minutes: number;
  /** Who changed in which minute of the range, the platform first. */
  points: readonly { names: string; time: string; minute: number }[];
}
