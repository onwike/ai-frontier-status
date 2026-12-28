import { DAILY_BUDGET, DAILY_LIMIT } from "../domain/sends.ts";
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

/** An entry in a table of the console. */
export interface Entry {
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
  /** How many contact emails may go out in a day, or null while the storage has no number. */
  contactBudget: number | null;
  /** When the outside check last answered a ping, or null before the first one. */
  pingedAt: string | null;
  /** A page of submissions with the newest one first, or null when nobody can read them. */
  submissions: { list: readonly Submission[]; more: boolean } | null;
  /** The newest requests without a message. */
  requests: readonly Entry[];
  diagnostics: Readonly<Record<keyof typeof WORDS.diagnostics.columns, readonly Entry[]>>;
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
    /** The requests without a message, or null when there are none and beside older submissions. */
    requests: Table | null;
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
    /** The classes of emails, each with its budget for a day or the line that stands for a missing one. */
    classes: readonly { name: string; sent: number; budget: number | string }[];
    /** Empty before the first ping. */
    lastPing: string;
  };
  diagnostics: {
    /** What stands in the place of the tables when there are none. */
    note: string;
    tables: readonly Table[];
  };
}

export interface Table {
  columns: readonly string[];
  rows: readonly { subject: string; detail: string; when: string }[];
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
  submissions: submissionsOf(data, reader, isOlder),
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

function submissionsOf(
  { submissions, requests: entries }: ConsoleData,
  reader: Reader,
  isOlder: boolean,
): ConsolePage["submissions"] {
  const { columns } = WORDS.submissions.requests;
  const requests = isOlder || entries.length === 0 ? null : tableOf(columns, entries, reader);
  if (submissions === null) return { note: COPY.noData, items: [], older: null, requests };
  const { list, more } = submissions;
  const last = list.at(-1);
  return {
    note: last === undefined ? WORDS.submissions.none : "",
    items: list.map((submission) => submissionOf(submission, reader)),
    older: more && last ? `/?before=${encodeURIComponent(last.id)}#submissions` : null,
    requests,
  };
}

function emailOf(
  { settings, testAlarm, sent, contactBudget, pingedAt }: ConsoleData,
  reader: Reader,
): ConsolePage["email"] {
  const { email } = WORDS;
  const when = (time: string) => atOf(new Date(time), reader);
  const today = Object.values(sent).reduce((all, count) => all + count, 0);
  // Test alarms count with the contact emails, whose budget they share.
  const counts: ConsoleData["sent"] = {
    ...sent,
    contact: (sent.contact ?? 0) + (sent["test alarm"] ?? 0),
  };
  const budgets = { ...DAILY_BUDGET, contact: contactBudget ?? COPY.noData };
  return {
    testAlarm: testAlarm === null ? "" : email.testAlarm(when(testAlarm.at), testAlarm.outcome),
    rules: email.rules(DAILY_LIMIT),
    digestHours: DIGEST_HOURS.map((hour) => ({
      hour,
      name: email.hour(timeOf(new Date(hour * HOUR_MS), { ...reader, zone: "UTC" })),
      on: hour === settings["digest-hour"],
    })),
    sent: today,
    limit: DAILY_LIMIT,
    line: email.sent(today, DAILY_LIMIT),
    classes: (["alarm", "contact", "catalog", "log scan"] as const).map((kind) => ({
      name: email.classes[kind],
      sent: counts[kind] ?? 0,
      budget: budgets[kind],
    })),
    lastPing: pingedAt === null ? "" : email.lastPing(when(pingedAt)),
  };
}

/** One table for each kind of entry that there is. */
function diagnosticsOf({ diagnostics }: ConsoleData, reader: Reader): ConsolePage["diagnostics"] {
  const { none, columns } = WORDS.diagnostics;
  const tables = (["sources", "alarms", "summaries", "fallbacks", "logs", "realRequests"] as const)
    .filter((kind) => diagnostics[kind].length > 0)
    .map((kind) => tableOf(columns[kind], diagnostics[kind], reader));
  return { note: tables.length === 0 ? none : "", tables };
}

const tableOf = (columns: readonly string[], entries: readonly Entry[], reader: Reader): Table => ({
  columns,
  rows: entries.map(({ subject, detail, at }) => ({
    subject,
    detail,
    when: at === null ? COPY.noData : dateAndTimeOf(new Date(at), reader),
  })),
});
