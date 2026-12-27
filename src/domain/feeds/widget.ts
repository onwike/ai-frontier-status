import type { FeedReader } from "./reading.ts";

export const readIncidentIo: FeedReader = () => ({ states: new Map(), unnamed: "Not listed" });

export const readFlashduty: FeedReader = () => ({ states: new Map(), unnamed: "Not listed" });
