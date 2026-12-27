import type { FeedReader } from "./reading.ts";

export const readSpaceXsi: FeedReader = () => ({ states: new Map(), unnamed: "Not listed" });
