import { inert } from "../domain/inert.ts";
import { COPY } from "./copy.ts";
import { dateAndTimeOf, type Reader } from "./time.ts";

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

const { submissions: WORDS } = COPY.console;

export function submissionOf(
  { id, receivedAt, standIn, stage, message }: Submission,
  reader: Reader,
): ShownSubmission {
  const { subject, details, text } = letterOf(message);
  return {
    id,
    when: dateAndTimeOf(new Date(receivedAt), reader),
    subject,
    details: [...details, [WORDS.standIn, standIn], [WORDS.stage, stage]],
    text,
    reply: message && replyTo(message),
    remove: WORDS.remove(message === null ? standIn : line(message.name)),
  };
}

export function letterOf(message: Message | null): Letter {
  if (message === null) return { subject: COPY.noData, details: [], text: "" };
  const { name, email, company, reason } = message;
  const details: Detail[] = [
    [WORDS.from, `${line(name)}, ${line(email)}`],
    [WORDS.company, line(company)],
    [WORDS.reason, line(reason)],
  ];
  return {
    subject: line(message.subject),
    details: details.filter(([, value]) => value !== ""),
    text: inert(message.message),
  };
}

/** A text from a field with a single line. */
const line = (text: string): string => inert(text).replace(/\s+/g, " ");

/** One address and nothing else: no name, quote, comma or bracket. */
const PLAIN_ADDRESS = /^[\w.!#$%&'*+/=?^`{|}~-]+@[a-z\d-]+(\.[a-z\d-]+)+$/i;

function replyTo({ name, email, subject }: Message): ShownSubmission["reply"] {
  if (!PLAIN_ADDRESS.test(email)) return null;
  const to = encodeURIComponent(email).replace("%40", "@");
  const about = encodeURIComponent(`Re: ${subject.replace(/[\s\p{C}]+/gu, " ")}`);
  return { address: `mailto:${to}?subject=${about}`, label: WORDS.replyTo(line(name)) };
}
