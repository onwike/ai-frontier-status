import type { Posture } from "./posture.ts";

/** Why a summary may not go out, or null when it may. */
export const objection: (text: string, posture: Posture) => string | null = () => null;
