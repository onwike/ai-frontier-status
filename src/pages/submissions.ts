import type { Reader } from "./time.ts";

/** What a visitor wrote into the contact form. */
export interface Message {
  name: string;
  email: string;
  company: string;
  subject: string;
  reason: string;
  message: string;
}

/** A submission as the storage has it. */
export interface Submission {
  id: string;
  receivedAt: string;
  standIn: string;
  stage: string;
  /** Null for an envelope that can't be opened. */
  message: Message | null;
}

type Detail = readonly [name: string, value: string];

/** A message for a person to read. No mail app makes a link of anything in it. */
export interface Letter {
  subject: string;
  details: readonly Detail[];
  text: string;
}

/** A submission as the console shows it. */
export interface ShownSubmission extends Letter {
  id: string;
  when: string;
  /** Null for a message without one plain address. */
  reply: { address: string; label: string } | null;
  remove: string;
}

const NOTHING: Letter = { subject: "", details: [], text: "" };

export const submissionOf = ({ id }: Submission, { zone }: Reader): ShownSubmission => ({
  ...NOTHING,
  id,
  when: zone,
  reply: null,
  remove: "",
});

export const letterOf = (message: Message | null): Letter => ({ ...NOTHING, ...message });
