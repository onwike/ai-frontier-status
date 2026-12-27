import type { Look } from "../look.ts";
import { about } from "../parts/about.ts";
import { contact } from "../parts/contact.ts";
import { dataHandling } from "../parts/data-handling.ts";
import { engineering } from "../parts/engineering.ts";
import { missing } from "../parts/missing.ts";
import { detail } from "./detail.ts";
import { card, frame } from "./frame.ts";
import { liveBoard } from "./live-board.ts";
import { providers } from "./providers.ts";

export const chart: Look = {
  frame,
  liveBoard,
  providers,
  detail,
  engineering,
  about,
  dataHandling,
  contact,
  missing,
  card,
};
