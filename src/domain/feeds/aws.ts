import type { FeedReader } from "./reading.ts";

export const readAws: FeedReader = () => ({ states: new Map(), unnamed: "Not listed" });
