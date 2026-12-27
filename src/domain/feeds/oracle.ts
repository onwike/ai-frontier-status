import type { FeedReader } from "./reading.ts";

export const readOracle: FeedReader = () => ({ states: new Map(), unnamed: "Not listed" });
