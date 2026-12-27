import type { Frame } from "../pages/frame.ts";
import type { LiveBoard } from "../pages/live-board.ts";
import type { Html } from "./html.ts";

/** Everything that draws the pages. The words and figures come from the pages themselves. */
export interface Look {
  /** Puts the bar and the footer around the content of a page. */
  frame: (frame: Frame, content: Html) => Html;
  liveBoard: (board: LiveBoard) => Html;
}
