import type { LookName } from "../pages/copy.ts";
import { chart } from "./chart/look.ts";
import type { Look } from "./look.ts";
import { orbit } from "./orbit/look.ts";

/** Every look that the site can take, under the name that its settings use. */
export const LOOKS: Readonly<Record<string, Look>> = {
  chart,
  orbit,
} satisfies Record<LookName, Look>;
