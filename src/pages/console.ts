import { DAILY_BUDGET, type SendClass } from "../domain/sends.ts";
import { DIGEST_HOURS, type Settings } from "../domain/settings.ts";
import { COPY } from "./copy.ts";
import { HOUR_MS, MINUTE_MS } from "./figures.ts";
import { submissionOf, type ShownSubmission, type Submission } from "./submissions.ts";
import { atOf, dateOf, timeOf, type Reader } from "./time.ts";

/** A change of a setting, as the audit has it. */
export interface SettingChange {
  at: string;
  old: string;
  new: string;
}

export interface TestAlarm {
  at: string;
  /** "Sent.", or what went wrong. */
  outcome: string;
}

interface Problem {
  subject: string;
  detail: string;
  at: string | null;
}

/** What the storage holds for the console. */
export interface ConsoleData {
  settings: Settings;
  /** The last change of the look, or null before the first one. */
  lookChange: SettingChange | null;
  /** The last test alarm, or null before the first one. */
  testAlarm: TestAlarm | null;
  /** How many emails of each class went out today. */
  sent: Partial<Record<SendClass, number>>;
  /** When the outside check last answered a ping, or null before the first one. */
  pingedAt: string | null;
  /** A page of submissions with the newest one first, or null when nobody can read them. */
  submissions: { list: readonly Submission[]; more: boolean } | null;
  diagnostics: Record<"sources" | "alarms" | "summaries" | "fallbacks", readonly Problem[]>;
}

/** Everything that the operations console shows. */
export interface ConsolePage {
  title: string;
  description: string;
  zone: string;
  look: {
    choices: readonly { id: string; name: string; on: boolean }[];
    /** This line and the next one are empty while there's nothing to say. */
    confirmation: string;
    lastChange: string;
  };
  submissions: {
    /** What stands in the place of an empty list. */
    note: string;
    items: readonly ShownSubmission[];
    /** The address of the next page, if there is one. */
    older: string | null;
  };
  switches: readonly Switch[];
  email: {
    /** What came of the last test alarm. Empty before the first one. */
    testAlarm: string;
    rules: string;
    digestHours: readonly { hour: number; name: string; on: boolean }[];
    sent: number;
    limit: number;
    line: string;
    /** The classes of emails, grouped by the budget that they share. */
    budgets: readonly { budget: number; classes: readonly { name: string; sent: number }[] }[];
    /** Empty before the first ping. */
    lastPing: string;
  };
  diagnostics: { note: string; tables: readonly unknown[] };
}

export interface Switch {
  id: string;
  name: string;
  /** What it switches. */
  text: string;
  on: boolean;
  locked: boolean;
}

const { console: WORDS } = COPY;

/** How long a new look needs to reach every visitor. */
const REACHES_ALL_MS = 2 * MINUTE_MS;

export const consolePage = (data: ConsoleData, reader: Reader): ConsolePage => ({
  title: `${COPY.site}: ${WORDS.name}`,
  description: WORDS.name,
  zone: reader.zone,
  look: lookOf(data, reader),
  submissions: submissionsOf(data, reader),
  switches: (["summaries", "real-requests", "alarm-emails"] as const).map((id) => ({
    id,
    ...WORDS.switches[id],
    on: data.settings[id],
    locked: id === "real-requests",
  })),
  email: emailOf(data, reader),
  diagnostics: { note: "", tables: [] },
});

function lookOf(
  { settings: { look }, lookChange }: ConsoleData,
  reader: Reader,
): ConsolePage["look"] {
  const names: Readonly<Record<string, string>> = WORDS.look.names;
  const nameOf = (id: string): string => names[id] ?? id;
  const choices = Object.entries(names).map(([id, name]) => ({ id, name, on: id === look }));
  if (lookChange === null) return { choices, confirmation: "", lastChange: "" };
  const at = new Date(lookChange.at);
  const isOnItsWay = reader.now.getTime() - at.getTime() < REACHES_ALL_MS;
  return {
    choices,
    confirmation: isOnItsWay ? WORDS.look.confirmation(nameOf(look)) : "",
    lastChange: WORDS.look.lastChange(
      `${dateOf(at, reader)} at ${timeOf(at, reader)}`,
      nameOf(lookChange.old),
      nameOf(lookChange.new),
    ),
  };
}

function submissionsOf({ submissions }: ConsoleData, reader: Reader): ConsolePage["submissions"] {
  if (submissions === null) return { note: COPY.noData, items: [], older: null };
  const { list, more } = submissions;
  const last = list.at(-1);
  return {
    note: last === undefined ? WORDS.submissions.none : "",
    items: list.map((submission) => submissionOf(submission, reader)),
    older: more && last ? `/?before=${encodeURIComponent(last.id)}#submissions` : null,
  };
}

/** The classes of emails in the order of their table, each budget with everything that comes out of it. */
const BUDGETS: readonly (readonly [keyof typeof DAILY_BUDGET, ...SendClass[]])[] = [
  ["alarm"],
  ["contact", "test alarm"],
  ["held contact"],
  ["catalog"],
  ["log scan"],
];

const sum = (counts: readonly number[]): number => counts.reduce((all, count) => all + count, 0);

function emailOf(
  { settings, testAlarm, sent, pingedAt }: ConsoleData,
  reader: Reader,
): ConsolePage["email"] {
  const { email } = WORDS;
  const when = (time: string) => atOf(new Date(time), reader);
  const today = sum(Object.values(sent));
  const limit = sum(Object.values(DAILY_BUDGET));
  return {
    testAlarm: testAlarm === null ? "" : email.testAlarm(when(testAlarm.at), testAlarm.outcome),
    rules: email.rules(limit),
    digestHours: DIGEST_HOURS.map((hour) => ({
      hour,
      name: email.hour(timeOf(new Date(hour * HOUR_MS), { ...reader, zone: "UTC" })),
      on: hour === settings["digest-hour"],
    })),
    sent: today,
    limit,
    line: email.sent(today, limit),
    budgets: BUDGETS.map((classes) => ({
      budget: DAILY_BUDGET[classes[0]],
      classes: classes.map((kind) => ({ name: email.classes[kind], sent: sent[kind] ?? 0 })),
    })),
    lastPing: pingedAt === null ? "" : email.lastPing(when(pingedAt)),
  };
}
