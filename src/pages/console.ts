import type { SendClass } from "../domain/sends.ts";
import type { Settings } from "../domain/settings.ts";
import { COPY } from "./copy.ts";
import { MINUTE_MS } from "./figures.ts";
import { dateOf, timeOf, type Reader } from "./time.ts";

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
  switches: (["summaries", "real-requests", "alarm-emails"] as const).map((id) => ({
    id,
    ...WORDS.switches[id],
    on: data.settings[id],
    locked: id === "real-requests",
  })),
  email: {
    testAlarm: "",
    rules: "",
    digestHours: [],
    sent: 0,
    limit: 0,
    line: "",
    budgets: [],
    lastPing: "",
  },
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
