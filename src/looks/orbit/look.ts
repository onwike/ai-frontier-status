import type { Look } from "../look.ts";
import { about } from "../parts/about.ts";
import { card } from "../parts/card.ts";
import { dataHandling } from "../parts/data-handling.ts";
import { missing } from "../parts/missing.ts";
import { detail } from "./detail.ts";
import { frame } from "./frame.ts";
import { liveBoard } from "./live-board.ts";
import { providers } from "./providers.ts";

export const orbit: Look = {
  frame,
  liveBoard,
  providers,
  detail,
  about,
  dataHandling,
  missing,
  card,
};
