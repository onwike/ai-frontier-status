import type { FeedReader } from "./reading.ts";

export const readInstatus: FeedReader = () => ({ states: new Map(), unnamed: "Not listed" });
