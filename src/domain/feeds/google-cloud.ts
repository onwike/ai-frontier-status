import type { FeedReader } from "./reading.ts";

export const readGoogleCloud: FeedReader = () => ({ states: new Map(), unnamed: "Not listed" });
