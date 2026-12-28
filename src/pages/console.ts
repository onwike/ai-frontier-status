import { DAILY_BUDGET, type SendClass } from "../domain/sends.ts";
import { DIGEST_HOURS, isLocked, LIMIT_RANGE, type Settings } from "../domain/settings.ts";
import { COPY } from "./copy.ts";
import { dollars, HOUR_MS, MINUTE_MS } from "./figures.ts";
import { submissionOf, type ShownSubmission, type Submission } from "./submissions.ts";
import { atOf, dateAndTimeOf, dateOf, timeOf, type Reader } from "./time.ts";

/** A change of a setting, as the audit has it. */
export interface SettingChange {
  at: string;
  old: string;
  new: string;
}

export interface TestAlarm {
  at: string;
  /** "Sent.", or what went wrong, in the words of the console. */
  outcome: string;
}

/** Something that went wrong. */
export interface Problem {
  subject: string;
  detail: string;
  /** Null when the storage has no time for it. */
  at: string | null;
}

/** What the storage holds for the console. */
export interface ConsoleData {
  settings: Settings;
  /** The last change of the look, or null before the first one. */
  lookChange: SettingChange | null;
  /** The look in the public site's store, or null when the store has none or is away. */
  publicLook: string | null;
  /** Dollars since the month began, or null while a bill isn't current. */
  spent: number | null;
  /** The last test alarm, or null before the first one. */
  testAlarm: TestAlarm | null;
  /** How many emails of each class went out today. */
  sent: Readonly<Record<string, number>>;
  contactBudget: number | null;
  /** When the outside check last answered a ping, or null before the first one. */
  pingedAt: string | null;
  /** A page of submissions with the newest one first, or null when nobody can read them. */
  submissions: { list: readonly Submission[]; more: boolean } | null;
  diagnostics: Readonly<Record<keyof typeof WORDS.diagnostics.columns, readonly Problem[]>>;
}

/** Everything that the operations console shows. */
export interface ConsolePage {
  title: string;
  description: string;
  zone: string;
  /** A page of older submissions has no other part of the console. */
  isOlder: boolean;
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
  spending: {
    spent: string;
    /** In dollars, or null while none is set. */
    limit: number | null;
    range: { min: number; max: number };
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
    classes: readonly { name: string; sent: number; budget: number | string }[];
    /** Empty before the first ping. */
    lastPing: string;
  };
  diagnostics: {
    /** What stands in the place of the tables when nothing is wrong. */
    note: string;
    tables: readonly {
      columns: readonly string[];
      rows: readonly { subject: string; detail: string; when: string }[];
    }[];
  };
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

const LOOK_NAMES: Readonly<Record<string, string>> = WORDS.look.names;
export const nameOfLook = (id: string): string => LOOK_NAMES[id] ?? id;

/** How long a new look needs to reach every visitor. */
const REACHES_ALL_MS = 2 * MINUTE_MS;

export const consolePage = (data: ConsoleData, reader: Reader, isOlder = false): ConsolePage => ({
  title: `${COPY.site}: ${WORDS.name}`,
  description: WORDS.name,
  zone: reader.zone,
  isOlder,
  look: lookOf(data, reader),
  submissions: submissionsOf(data, reader),
  spending: {
    spent: data.spent === null ? COPY.noData : dollars(data.spent),
    limit: data.settings["monthly-limit"],
    range: LIMIT_RANGE,
  },
  switches: (["summaries", "real-requests", "alarm-emails"] as const).map((id) => ({
    id,
    ...WORDS.switches[id],
    on: data.settings[id],
    locked: isLocked(id, data.settings),
  })),
  email: emailOf(data, reader),
  diagnostics: diagnosticsOf(data, reader),
});

function lookOf(
  { settings: { look }, lookChange, publicLook }: ConsoleData,
  reader: Reader,
): ConsolePage["look"] {
  const choices = Object.entries(LOOK_NAMES).map(([id, name]) => ({ id, name, on: id === look }));
  if (lookChange === null) return { choices, confirmation: "", lastChange: "" };
  const at = new Date(lookChange.at);
  const isOnItsWay = publicLook === look && reader.now.getTime() - at.getTime() < REACHES_ALL_MS;
  return {
    choices,
    confirmation: isOnItsWay ? WORDS.look.confirmation(nameOfLook(look)) : "",
    lastChange: WORDS.look.lastChange(
      `${dateOf(at, reader)} at ${timeOf(at, reader)}`,
      nameOfLook(lookChange.old),
      nameOfLook(lookChange.new),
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
    classes: [],
    budgets: BUDGETS.map((classes) => ({
      budget: DAILY_BUDGET[classes[0]],
      classes: classes.map((kind) => ({ name: email.classes[kind], sent: sent[kind] ?? 0 })),
    })),
    lastPing: pingedAt === null ? "" : email.lastPing(when(pingedAt)),
  };
}

/** One table for each kind of trouble that there is. */
function diagnosticsOf({ diagnostics }: ConsoleData, reader: Reader): ConsolePage["diagnostics"] {
  const { none, columns } = WORDS.diagnostics;
  const tables = (["sources", "alarms", "summaries", "fallbacks"] as const)
    .filter((kind) => diagnostics[kind].length > 0)
    .map((kind) => ({
      columns: columns[kind],
      rows: diagnostics[kind].map(({ subject, detail, at }) => ({
        subject,
        detail,
        when: at === null ? COPY.noData : dateAndTimeOf(new Date(at), reader),
      })),
    }));
  return { note: tables.length === 0 ? none : "", tables };
}
