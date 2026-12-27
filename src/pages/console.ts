import type { Reader } from "./time.ts";

/** A change of a setting, as the audit has it. */
export interface SettingChange {
  at: string;
  old: string;
  new: string;
}

/** What the storage holds for the console. */
export interface ConsoleData {
  /** The look that is on. */
  look: string;
  lookChange: SettingChange | null;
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
}

export const consolePage: (data: ConsoleData, reader: Reader) => ConsolePage = () => ({
  title: "",
  description: "",
  zone: "",
  look: { choices: [], confirmation: "", lastChange: "" },
});
