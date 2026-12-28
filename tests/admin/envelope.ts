/** The tables and the view of the contact Worker, as far as the admin uses them. */
export const TABLES = [
  `CREATE TABLE requests (
    id TEXT PRIMARY KEY, received_at TEXT, stand_in TEXT, stage TEXT,
    count INTEGER NOT NULL DEFAULT 1, note TEXT
  )`,
  `CREATE TABLE submissions (
    id TEXT PRIMARY KEY REFERENCES requests (id), received_at TEXT, envelope TEXT
  )`,
  `CREATE VIEW console_requests AS
    SELECT id, stand_in AS name, stage, count, note, received_at AS at
    FROM requests WHERE id NOT IN (SELECT id FROM submissions)`,
];

const RSA = { name: "RSA-OAEP", hash: "SHA-256" };
const SIZE = { modulusLength: 3072, publicExponent: new Uint8Array([1, 0, 1]) };
const base64 = (bytes: ArrayBuffer | Uint8Array): string =>
  btoa(String.fromCharCode(...new Uint8Array(bytes)));

/** The pair of keys behind the envelopes, with the private one as the admin gets it. */
export async function makeSeal(): Promise<{ publicKey: CryptoKey; privateKey: string }> {
  const pair = (await crypto.subtle.generateKey({ ...RSA, ...SIZE }, true, [
    "wrapKey",
    "unwrapKey",
  ])) as CryptoKeyPair;
  const privateKey = (await crypto.subtle.exportKey("pkcs8", pair.privateKey)) as ArrayBuffer;
  return { publicKey: pair.publicKey, privateKey: base64(privateKey) };
}

/** Puts something into an envelope as the contact Worker does. */
export async function seal(content: unknown, publicKey: CryptoKey): Promise<string> {
  const { subtle } = crypto;
  const aes = { name: "AES-GCM", length: 256 };
  const key = (await subtle.generateKey(aes, true, ["encrypt"])) as CryptoKey;
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const text = new TextEncoder().encode(JSON.stringify(content));
  const data = await subtle.encrypt({ name: "AES-GCM", iv }, key, text);
  const wrapped = await subtle.wrapKey("raw", key, publicKey, RSA);
  return JSON.stringify({ key: base64(wrapped), iv: base64(iv), data: base64(data) });
}
