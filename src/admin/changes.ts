import { COPY } from "../pages/copy.ts";
import type { Env } from "./env.ts";
import { changeSetting, publishSettings, type Hand } from "./settings.ts";

/** Does what a form asks for, or returns false for a value that the console doesn't offer. */
type Change = (form: FormData, hand: Hand, env: Env) => Promise<boolean>;

/** Turns a switch on or off. */
const turn =
  (name: "summaries" | "alarm-emails"): Change =>
  async (form, hand, { DB }) => {
    const on = form.get("on");
    if (on !== "true" && on !== "false") return false;
    await changeSetting(DB, name, on === "true", hand);
    return true;
  };

/** Every change, under the address that its form posts to. */
export const CHANGES: Readonly<Record<string, Change>> = {
  "/look": async (form, hand, env) => {
    const look = form.get("look");
    if (typeof look !== "string" || !Object.hasOwn(COPY.console.look.names, look)) return false;
    await changeSetting(env.DB, "look", look, hand);
    await publishSettings(env);
    return true;
  },
  "/summaries": turn("summaries"),
  "/alarm-emails": turn("alarm-emails"),
};
