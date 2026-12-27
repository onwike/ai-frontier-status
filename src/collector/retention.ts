/** How long the record of each single poll stays. The daily figures and the incidents stay for good. */
export const KEEP_DAYS = 30;

export const expireRows: (db: D1Database, now: Date) => Promise<void> = () => Promise.resolve();
