import type { FeedReader } from "./reading.ts";

export const readAzure: FeedReader = () => ({ states: new Map(), unnamed: "Not listed" });
