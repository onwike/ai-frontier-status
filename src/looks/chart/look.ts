import type { Look } from "../look.ts";
import { detail } from "./detail.ts";
import { frame } from "./frame.ts";
import { liveBoard } from "./live-board.ts";
import { missing } from "./missing.ts";
import { providers } from "./providers.ts";

export const chart: Look = { frame, liveBoard, providers, detail, missing };
