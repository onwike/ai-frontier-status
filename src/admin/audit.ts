/** Who does something in the console, and when. */
export interface Hand {
  who: string;
  now: Date;
}

/** The statement that notes in the audit what somebody did. */
export const note = (
  db: D1Database,
  { who, now }: Hand,
  name: string,
  old: string | null,
  next: string | null,
): D1PreparedStatement =>
  db
    .prepare("INSERT INTO audit (at, who, name, old, new) VALUES (?, ?, ?, ?, ?)")
    .bind(now.toISOString(), who, name, JSON.stringify(old), JSON.stringify(next));
