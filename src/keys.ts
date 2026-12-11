/**
 * Identities and signatures. A user is an Ed25519 key pair, known by its
 * public key, in hex. Uses WebCrypto, so it runs in Node and in browsers.
 */

/** Bytes backed by a plain ArrayBuffer, which is what WebCrypto accepts. */
export type Bytes = Uint8Array<ArrayBuffer>;

const HEX = /^(?:[0-9a-f]{2})*$/;

export function toHex(bytes: Uint8Array): string {
  let out = "";
  for (const b of bytes) out += b.toString(16).padStart(2, "0");
  return out;
}

/** Decodes lowercase hex. Returns undefined if the text is anything else. */
export function fromHex(hex: string): Bytes | undefined {
  if (!HEX.test(hex)) return undefined;
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

/** A public key: the 32-byte Ed25519 public key in lowercase hex. */
export const PUBLIC_KEY = /^[0-9a-f]{64}$/;
/** A secret: the 32-byte Ed25519 seed in lowercase hex. */
const SECRET = /^[0-9a-f]{64}$/;
const SIGNATURE = /^[0-9a-f]{128}$/;

/** A user who can sign: the holder of a private key. */
export interface Identity {
  /** The public key, in hex. Safe to share. */
  readonly publicKey: string;
  /** The private key, in hex. This is what goes in the key file. */
  readonly secret: string;
  /** Signs data and returns the signature in hex. */
  sign(data: Bytes): Promise<string>;
}

// WebCrypto imports a private key only in PKCS#8 form. For Ed25519 that is
// this fixed prefix followed by the 32-byte secret.
const PKCS8_PREFIX = fromHex("302e020100300506032b657004220420")!;

/** Loads an identity from the contents of a key file. */
export async function loadIdentity(secret: string): Promise<Identity> {
  const seed = SECRET.test(secret) ? fromHex(secret) : undefined;
  if (seed === undefined) throw new Error("not a private key: want 64 lowercase hex characters");
  const pkcs8 = new Uint8Array(PKCS8_PREFIX.length + seed.length);
  pkcs8.set(PKCS8_PREFIX);
  pkcs8.set(seed, PKCS8_PREFIX.length);
  const key = await crypto.subtle.importKey("pkcs8", pkcs8, "Ed25519", true, ["sign"]);

  // The JSON form of the key is the only export that includes the public half.
  const jwk = await crypto.subtle.exportKey("jwk", key);
  if (jwk.x === undefined) throw new Error("could not derive the public key");
  const base64 = jwk.x.replaceAll("-", "+").replaceAll("_", "/");
  const publicKey = toHex(Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)));

  return {
    publicKey,
    secret,
    async sign(data) {
      return toHex(new Uint8Array(await crypto.subtle.sign("Ed25519", key, data)));
    },
  };
}

/** Creates a new identity with a random private key. */
export function newIdentity(): Promise<Identity> {
  return loadIdentity(toHex(crypto.getRandomValues(new Uint8Array(32))));
}

/** Reports whether `signature` is the signature by `publicKey` of `data`. Never throws. */
export async function verify(publicKey: string, data: Bytes, signature: string): Promise<boolean> {
  if (!PUBLIC_KEY.test(publicKey) || !SIGNATURE.test(signature)) return false;
  try {
    const key = await crypto.subtle.importKey("raw", fromHex(publicKey)!, "Ed25519", false, ["verify"]);
    return await crypto.subtle.verify("Ed25519", key, fromHex(signature)!, data);
  } catch {
    return false;
  }
}
