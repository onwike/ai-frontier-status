/** What every answer carries. */
const COMMON = {
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "Permissions-Policy": "camera=(), geolocation=(), microphone=(), payment=(), usb=()",
  "Cross-Origin-Opener-Policy": "same-origin",
} as const;

/** The headers of every page. */
export const HEADERS = {
  "Content-Type": "text/html; charset=utf-8",
  "Cache-Control": "no-cache",
  "Content-Security-Policy-Report-Only": [
    "default-src 'none'",
    "script-src 'self'",
    "style-src 'self'",
    "font-src 'self'",
    "img-src 'self'",
    "connect-src 'self'",
    "form-action 'self'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
  ].join("; "),
  ...COMMON,
} as const;

/** The headers of a file beside the pages. Every site may read it and keep it for a minute. */
export const FILE_HEADERS = {
  "Cache-Control": "public, max-age=60",
  "Content-Security-Policy": "default-src 'none'",
  "Access-Control-Allow-Origin": "*",
  ...COMMON,
} as const;

/** The headers of a file that counts for this moment alone. */
export const MOMENT_HEADERS = { ...FILE_HEADERS, "Cache-Control": "no-store" } as const;

/** The headers of a file that stays as it is. */
export const LASTING_HEADERS = {
  ...FILE_HEADERS,
  "Cache-Control": "public, max-age=31536000, immutable",
} as const;

/** The headers of the sitemap. Chrome shows an XML file with styles and pictures that it adds. */
export const SITEMAP_HEADERS = {
  ...FILE_HEADERS,
  "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; img-src data:",
} as const;

/** The headers of a page, with those of the contact Worker's answer on top. */
export function pageHeaders(robots: string, own = new Headers()): Headers {
  const headers = new Headers({ ...HEADERS, "X-Robots-Tag": robots });
  for (const [name, value] of own) headers.set(name, value);
  return headers;
}

/** An answer of another Worker, with what every answer carries below its own headers. */
export function withCommon(answer: Response): Response {
  for (const [name, value] of Object.entries(COMMON)) {
    if (!answer.headers.has(name)) answer.headers.set(name, value);
  }
  return answer;
}
