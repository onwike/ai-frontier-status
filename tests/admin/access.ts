import { vi } from "vitest";

/** The Access application that the tests run behind. */
export const DOOR = {
  TEAM_DOMAIN: "https://team.example.com",
  POLICY_AUD: "0123456789abcdef",
};
export const OWNER = "owner@example.com";
/** The time at which the tests take place, in seconds. */
export const NOW = Date.UTC(2026, 11, 17, 18, 31) / 1000;

const RS256 = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" };

export interface Key {
  id: string;
  pair: CryptoKeyPair;
}

export async function makeKey(id: string): Promise<Key> {
  const size = { modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]) };
  const pair = await crypto.subtle.generateKey({ ...RS256, ...size }, true, ["sign", "verify"]);
  return { id, pair: pair as CryptoKeyPair };
}

/** Publishes the keys as the team does, and lists every request for them. */
export async function publishKeys(...keys: readonly Key[]): Promise<string[]> {
  const published = await Promise.all(
    keys.map(async ({ id, pair }) => ({
      ...((await crypto.subtle.exportKey("jwk", pair.publicKey)) as JsonWebKey),
      kid: id,
    })),
  );
  const asked: string[] = [];
  vi.stubGlobal("fetch", (url: string) => {
    asked.push(url);
    return Promise.resolve(Response.json({ keys: published }));
  });
  return asked;
}

const CLAIMS = {
  aud: [DOOR.POLICY_AUD],
  email: OWNER,
  exp: NOW + 3_600,
  iat: NOW - 60,
  nbf: NOW - 60,
  iss: DOOR.TEAM_DOMAIN,
  type: "app",
};

/** A token as Access writes it, apart from what the test changes. */
export async function tokenOf(
  key: Key,
  claims: Record<string, unknown> = {},
  head: Record<string, unknown> = {},
): Promise<string> {
  const content = `${partOf({ alg: "RS256", kid: key.id, typ: "JWT", ...head })}.${partOf({ ...CLAIMS, ...claims })}`;
  const signature = await crypto.subtle.sign(
    RS256.name,
    key.pair.privateKey,
    new TextEncoder().encode(content),
  );
  return `${content}.${base64url(new Uint8Array(signature))}`;
}

export const partOf = (content: unknown): string =>
  base64url(new TextEncoder().encode(JSON.stringify(content)));

export const base64url = (bytes: Uint8Array): string =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
