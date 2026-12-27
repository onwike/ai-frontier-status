import { HEADERS as PUBLIC } from "../site/headers.ts";

const { "Content-Security-Policy-Report-Only": policy, ...shared } = PUBLIC;

/** The headers of every answer. */
export const HEADERS = {
  ...shared,
  "Cache-Control": "no-store",
  "Content-Security-Policy": policy,
  "X-Robots-Tag": "noindex",
} as const;
