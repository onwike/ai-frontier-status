import { currentSettings } from "../collector/settings.ts";
import { DIGEST_HOURS, isLocked, LIMIT_RANGE } from "../domain/settings.ts";
import { COPY } from "../pages/copy.ts";
import type { Hand } from "./audit.ts";
import type { Env } from "./env.ts";
import { changeSetting, publishSettings } from "./settings.ts";
import { deleteSubmission } from "./submissions.ts";
import { sendTestAlarm } from "./test-alarm.ts";

/** Does what a form asks for, or returns false for a value that the console doesn't offer. */
type Change = (form: FormData, hand: Hand, env: Env) => Promise<boolean>;

/** Turns a switch on or off, unless it's locked. */
const turn =
  (name: "summaries" | "real-requests" | "alarm-emails"): Change =>
  async (form, hand, { DB }) => {
    const on = form.get("on");
    if (on !== "true" && on !== "false") return false;
    if (isLocked(name, await currentSettings(DB))) return false;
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
  "/real-requests": turn("real-requests"),
  "/alarm-emails": turn("alarm-emails"),
  "/monthly-limit": async (form, hand, { DB }) => {
    const dollars = Number(form.get("dollars"));
    const isWhole = Number.isInteger(dollars) && String(dollars) === form.get("dollars");
    if (!isWhole || dollars < LIMIT_RANGE.min || dollars > LIMIT_RANGE.max) return false;
    await changeSetting(DB, "monthly-limit", dollars, hand);
    return true;
  },
  "/digest-hour": async (form, hand, { DB }) => {
    const hour = DIGEST_HOURS.find((one) => String(one) === form.get("hour"));
    if (hour === undefined) return false;
    await changeSetting(DB, "digest-hour", hour, hand);
    return true;
  },
  "/test-alarm": async (_, hand, env) => {
    await sendTestAlarm(env, hand);
    return true;
  },
  "/submissions/delete": async (form, hand, env) => {
    const id = form.get("id");
    if (typeof id !== "string") return false;
    await deleteSubmission(id, hand, env);
    return true;
  },
};
