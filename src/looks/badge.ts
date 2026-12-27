import type { Rated } from "../domain/posture.ts";
import { html, type Html } from "./html.ts";

/** The site's name and the state of the board, small enough for a README. */
export const badge = (state: Rated): Html => html`${state}`;
