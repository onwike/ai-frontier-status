import type { Look } from "../look.ts";
import { about } from "../parts/about.ts";
import { dataHandling } from "../parts/data-handling.ts";
import { detail } from "./detail.ts";
import { frame } from "./frame.ts";
import { liveBoard } from "./live-board.ts";
import { missing } from "../parts/missing.ts";
import { providers } from "../parts/providers.ts";

export const chart: Look = { frame, liveBoard, providers, detail, about, dataHandling, missing };
