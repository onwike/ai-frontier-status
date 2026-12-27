import { parseJson, record, type Fields } from "../domain/shape.ts";
import { bytesOf } from "./base64.ts";

/** The Access application that the admin stands behind. */
export interface Door {
  /** The address of the Access team, such as https://example.cloudflareaccess.com. */
  TEAM_DOMAIN: string;
  /** The audience tag of the application. */
  POLICY_AUD: string;
}

const RS256 = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" };
const TIMEOUT_MS = 10_000;

/** The email address in the request's Access token, or null unless the token is valid. */
export async function visitorOf(request: Request, door: Door, now: Date): Promise<string | null> {
  const token = request.headers.get("Cf-Access-Jwt-Assertion");
  if (token === null || !door.POLICY_AUD) return null;
  try {
    const claims = await signedClaims(token, door.TEAM_DOMAIN);
    return claims === null ? null : personIn(claims, door, now);
  } catch (error) {
    console.warn("An Access token can't be checked.", error);
    return null;
  }
}

/** What the token says, once its signature proves that the team wrote it. */
async function signedClaims(token: string, team: string): Promise<Fields | null> {
  const [head = "", body = "", signature = "", ...more] = token.split(".");
  const { alg, kid } = fieldsIn(head);
  if (alg !== "RS256" || typeof kid !== "string" || more.length > 0) return null;
  const published = await publishedKey(kid, team);
  if (published === undefined) return null;
  const key = await crypto.subtle.importKey("jwk", published, RS256, false, ["verify"]);
  const content = new TextEncoder().encode(`${head}.${body}`);
  const isSigned = await crypto.subtle.verify(RS256.name, key, bytesOf(signature), content);
  return isSigned ? fieldsIn(body) : null;
}

const fieldsIn = (part: string): Fields =>
  record(parseJson(new TextDecoder().decode(bytesOf(part))), "A part of the token");

function personIn(claims: Fields, { TEAM_DOMAIN, POLICY_AUD }: Door, now: Date): string | null {
  const { iss, aud, nbf, exp, email } = claims;
  const seconds = now.getTime() / 1000;
  const isForUs = iss === TEAM_DOMAIN && [aud].flat().includes(POLICY_AUD);
  const isCurrent =
    typeof nbf === "number" && nbf <= seconds && typeof exp === "number" && seconds < exp;
  return isForUs && isCurrent && typeof email === "string" && email !== "" ? email : null;
}

let keys = new Map<string, JsonWebKey>();

/** The team's public key with this id. The team changes its keys, so an unknown id reads them again. */
async function publishedKey(id: string, team: string): Promise<JsonWebKey | undefined> {
  if (!keys.has(id)) {
    const signal = AbortSignal.timeout(TIMEOUT_MS);
    const response = await fetch(`${team}/cdn-cgi/access/certs`, { signal });
    if (!response.ok) throw new Error(`The team's keys answered HTTP ${String(response.status)}.`);
    const published = await response.json<{ keys: (JsonWebKey & { kid: string })[] }>();
    keys = new Map(published.keys.map((key) => [key.kid, key]));
  }
  return keys.get(id);
}
