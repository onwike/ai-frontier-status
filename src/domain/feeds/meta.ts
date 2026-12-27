import type { FeedReader } from "./reading.ts";

export const readMeta: FeedReader = () => ({ states: new Map(), unnamed: "Not listed" });
