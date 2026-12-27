import type { State } from "./state.ts";

export const availability: (
  history: readonly { state: State; readAt: Date }[],
  from: Date,
  to: Date,
) => number | null = () => null;
