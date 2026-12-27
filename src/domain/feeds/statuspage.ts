import type { FeedReader } from "./reading.ts";

export const readStatuspage: FeedReader = () => ({ states: new Map(), unnamed: "Not listed" });
