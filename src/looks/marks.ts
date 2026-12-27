import type { State } from "../domain/state.ts";
import { Html } from "./html.ts";

/** A class that gives an element the colours of a state. Not listed looks like Unknown. */
export const stateClass: (state: State | null) => string = () => "";

/** A state with its sign, so that it never rests on its colour alone. */
export const stateLine: (state: State, text?: string) => Html = () => new Html("");

/** The pattern that lies over a mark in this state. */
export const hatchOf: (state: State | null) => string | null = () => null;

/** A row of marks as one drawing. */
export const strip: (states: readonly (State | null)[], label: string) => Html = () => new Html("");

/** A line through the values, broken where one is missing. */
export const linePath: (
  values: readonly (number | null)[],
  x: (index: number) => number,
  y: (value: number) => number,
) => string = () => "";
