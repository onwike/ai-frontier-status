import { chart } from "./chart/look.ts";
import type { Look } from "./look.ts";

/** Every look that the site can take, under the name that its settings use. */
export const LOOKS: Readonly<Record<string, Look>> = { chart };
