/** What the board shows for a product, for a platform and for a part of one. */
export type State = "Operational" | "Degraded" | "Down" | "Unknown" | "Not listed";

/** The states a status page can report. The board adds the other two itself. */
export type ReportedState = "Operational" | "Degraded" | "Down";

export type Trouble = "Degraded" | "Down";

export const isTrouble = (state: State | undefined): state is Trouble =>
  state === "Degraded" || state === "Down";
