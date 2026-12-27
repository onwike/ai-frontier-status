import type { Look } from "../look.ts";
import { frame } from "./frame.ts";
import { liveBoard } from "./live-board.ts";

export const chart: Look = { frame, liveBoard };
