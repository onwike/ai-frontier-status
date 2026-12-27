import type { AboutPage } from "../pages/about.ts";
import type { DataSection } from "../pages/data-handling.ts";
import type { Detail } from "../pages/detail.ts";
import type { EngineeringPage } from "../pages/engineering.ts";
import type { Frame } from "../pages/frame.ts";
import type { LiveBoard } from "../pages/live-board.ts";
import type { ProvidersPage } from "../pages/providers.ts";
import type { Html } from "./html.ts";

/** Everything that draws the pages. The words and figures come from the pages themselves. */
export interface Look {
  /** Puts the bar and the footer around the content of a page. */
  frame: (frame: Frame, content: Html) => Html;
  liveBoard: (board: LiveBoard) => Html;
  providers: (page: ProvidersPage) => Html;
  detail: (page: Detail) => Html;
  engineering: (page: EngineeringPage) => Html;
  about: (page: AboutPage) => Html;
  dataHandling: (sections: readonly DataSection[]) => Html;
  /** Takes what the contact Worker puts on the page, or null when it has no answer. */
  contact: (part: Html | null) => Html;
  /** What an address without a page shows. */
  missing: Html;
  /** The picture for shared links to the page with this name. */
  card: (page: string) => Html;
}
