/**
 * Sealing bytes to chosen readers, and opening them. See "Private items" and
 * "Private memory" in docs/format.md, which this follows byte for byte. It
 * knows nothing of items: `src/private.ts` says what is sealed. Uses WebCrypto
 * and nothing else.
 *
 * Every AES key here encrypts exactly one thing, which is the only reason that
 * a nonce of zeros is safe. A change that could use a key twice breaks it all.
 */
import { type Bytes, concat, fromHex, type Identity, toHex } from "./keys.ts";
import { InvalidFile } from "./signed.ts";

const KEM = "MLKEM768-X25519";
/** The bytes of an encryption key, which is the public half. */
const ENCRYPT_KEY_BYTES = 1216;
/** The bytes that `encapsulateBits` gives to send. */
const ENCAPSULATED_BYTES = 1120;
/** The bytes of the content key, of each key made from it, and of a hash. */
const KEY_BYTES = 32;
const TAG_BYTES = 16;
/** The bytes at the start of a sealed file that tie it to its key. */
const COMMIT_BYTES = 32;
const SLOT_BYTES = ENCAPSULATED_BYTES + KEY_BYTES + TAG_BYTES;
const SALT_BYTES = 32;
/** The fewest bytes that the padded text takes. It is a power of two. */
const LEAST_PADDED = 1024;
/** The fewest bytes that the padded image in a sealed file takes, and the most. Both are powers of two. */
const LEAST_PADDED_FILE = 262_144;
const MOST_PADDED_FILE = 8_388_608;
/** The bytes before the text that say how long it is. */
const LENGTH_BYTES = 4;

/** The most people who can open one thing, with its author. */
export const MAX_READERS = 255;

/** A public encryption key: 1,216 bytes in lowercase hex. */
export const ENCRYPT_KEY = new RegExp(`^[0-9a-f]{${ENCRYPT_KEY_BYTES * 2}}$`);

/** The private memory is padded to a whole number of steps of this many bytes: at least one, and at most `MOST_STEPS`. */
const MEMORY_STEP = 10_240;
const MOST_STEPS = 100;

/** The name of the file in a user's tree that holds their private memory. */
export const MEMORY_FILE = "private-memory.txt";

/** What tells the keys of one kind of sealed thing from those of another. Fixed here: no caller gives one. */
interface Kind {
  readonly commit: string;
  readonly slot: string;
  readonly post: string;
  /** What to call one in a message. */
  readonly name: string;
}

const ITEM: Kind = {
  commit: "nntp2 private commit 1",
  slot: "nntp2 private slot 1",
  post: "nntp2 private post 1",
  name: "private item",
};
const MEMORY: Kind = {
  commit: "nntp2 private memory commit 1",
  slot: "nntp2 private memory slot 1",
  post: "nntp2 private memory post 1",
  name: "private memory",
};

const label = (text: string): Bytes => new TextEncoder().encode(text);
const NONCE = new Uint8Array(12);
const NO_SALT = new Uint8Array(0);

/** What opens the things sealed to a user. Their secret gives it. */
export interface Encryption {
  /** The public half, in hex: the one the profile publishes. */
  readonly encryptKey: string;
  readonly privateKey: CryptoKey;
}

/** The encryption key of each user asked about, by their public key. */
const known = new Map<string, Promise<Encryption>>();

/** The user's encryption key, which is always the same for the same secret. */
export function encryptionOf(identity: Identity): Promise<Encryption> {
  const encryption = known.get(identity.publicKey) ?? deriveEncryption(identity);
  known.set(identity.publicKey, encryption);
  return encryption;
}

async function deriveEncryption(identity: Identity): Promise<Encryption> {
  const seed = await crypto.subtle.deriveBits(
    { name: "HKDF", hash: "SHA-256", salt: NO_SALT, info: label("nntp2 encrypt 1") },
    await crypto.subtle.importKey("raw", fromHex(identity.secret)!, "HKDF", false, ["deriveBits"]),
    KEY_BYTES * 8,
  );
  const privateKey = await crypto.subtle.importKey("raw-seed", seed, KEM, false, ["decapsulateBits"]);
  const publicKey = await crypto.subtle.getPublicKey(privateKey, ["encapsulateBits"]);
  return { encryptKey: toHex(new Uint8Array(await crypto.subtle.exportKey("raw-public", publicKey))), privateKey };
}

/** Makes a shared secret that only the holder of `encryptKey` can make again from `sent`. */
async function encapsulate(encryptKey: string): Promise<{ shared: Bytes; sent: Bytes }> {
  const raw = ENCRYPT_KEY.test(encryptKey) ? fromHex(encryptKey) : undefined;
  if (raw === undefined) throw new Error("not an encryption key");
  const key = await crypto.subtle.importKey("raw-public", raw, KEM, false, ["encapsulateBits"]);
  const { sharedKey, ciphertext } = await crypto.subtle.encapsulateBits(KEM, key);
  return { shared: new Uint8Array(sharedKey), sent: new Uint8Array(ciphertext) };
}

/** Whether anything can be sealed to `encryptKey`. Its owner can publish any bytes as one. Never throws. */
export async function isUsable(encryptKey: string): Promise<boolean> {
  try {
    await encapsulate(encryptKey);
    return true;
  } catch {
    return false;
  }
}

async function sha256(...parts: readonly Uint8Array[]): Promise<Bytes> {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", concat(...parts)));
}

/** An AES key from `secret`, which is 32 bytes that nobody could guess. */
async function aesKey(secret: Bytes, salt: Bytes, info: Bytes): Promise<CryptoKey> {
  return crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt, info },
    await crypto.subtle.importKey("raw", secret, "HKDF", false, ["deriveKey"]),
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

/**
 * The key of one slot. `itemKey` is the item's `<public key>/<contentid>/<version>`,
 * and for the memory what `memoryKey` gives.
 */
async function slotKey(
  kind: Kind,
  shared: Bytes,
  itemKey: string,
  sent: Bytes,
  encryptKey: string,
): Promise<CryptoKey> {
  // Hashed, because HKDF in Node takes at most 1,024 bytes of info.
  const about = await sha256(label(itemKey), sent, fromHex(encryptKey)!);
  return aesKey(shared, NO_SALT, concat(label(kind.slot), about));
}

const postKey = (kind: Kind, contentKey: Bytes, salt: Bytes, itemKey: string): Promise<CryptoKey> =>
  aesKey(contentKey, salt, label(`${kind.post}${itemKey}`));

const commitTo = (kind: Kind, contentKey: Bytes): Promise<Bytes> => sha256(label(kind.commit), contentKey);

async function encrypt(key: CryptoKey, text: Bytes, additionalData = new Uint8Array(0)): Promise<Bytes> {
  return new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: NONCE, additionalData }, key, text));
}

/** The text, or undefined if it was not encrypted with this key or is not as it was. */
async function decrypt(key: CryptoKey, sealed: Bytes, additionalData = new Uint8Array(0)): Promise<Bytes | undefined> {
  try {
    return new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: NONCE, additionalData }, key, sealed));
  } catch {
    return undefined;
  }
}

/** What `length` bytes take once padded: a power of two, and no less than `least`, which is one. */
function paddedSize(length: number, least: number): number {
  let size = least;
  while (size < LENGTH_BYTES + length) size *= 2;
  return size;
}

/** The length, then the text, then zeros up to `size`, so that the size says little. */
function pad(text: Bytes, size: number): Bytes {
  const out = new Uint8Array(size);
  new DataView(out.buffer).setUint32(0, text.length);
  out.set(text, LENGTH_BYTES);
  return out;
}

function unpad(padded: Bytes): Bytes {
  const length = padded.length < LENGTH_BYTES ? Infinity : new DataView(padded.buffer, padded.byteOffset).getUint32(0);
  if (LENGTH_BYTES + length > padded.length) throw new InvalidFile("the sealed text is cut short");
  return padded.slice(LENGTH_BYTES, LENGTH_BYTES + length);
}

/** `items` in an order that says nothing. */
function shuffled<T>(items: readonly T[]): T[] {
  return items
    .map((item) => ({ item, at: toHex(crypto.getRandomValues(new Uint8Array(16))) }))
    .sort((a, b) => (a.at < b.at ? -1 : 1))
    .map(({ item }) => item);
}

/**
 * Seals `padded` with a key made from `contentKey` and a new salt, after `head`:
 * the commitment, the count and the slots. The salt is made here, and nobody
 * can give one: the same salt with another text would use one key twice, and
 * show both texts to anyone who has both files.
 */
async function sealAfter(kind: Kind, head: Bytes, contentKey: Bytes, itemKey: string, padded: Bytes): Promise<Bytes> {
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const before = concat(head, salt);
  return concat(before, await encrypt(await postKey(kind, contentKey, salt, itemKey), padded, before));
}

/** Seals `padded` with a new content key, with a slot for each of `encryptKeys`. */
async function sealTo(kind: Kind, itemKey: string, encryptKeys: readonly string[], padded: Bytes): Promise<Bytes> {
  const contentKey = crypto.getRandomValues(new Uint8Array(KEY_BYTES));
  const slots = await Promise.all(
    encryptKeys.map(async (encryptKey) => {
      const { shared, sent } = await encapsulate(encryptKey);
      return concat(sent, await encrypt(await slotKey(kind, shared, itemKey, sent, encryptKey), contentKey));
    }),
  );
  const head = concat(await commitTo(kind, contentKey), new Uint8Array([slots.length]), ...shuffled(slots));
  return sealAfter(kind, head, contentKey, itemKey, padded);
}

/** The text of an item, padded to a power of two. */
const padItem = (text: Bytes): Bytes => pad(text, paddedSize(text.length, LEAST_PADDED));

/**
 * Seals `text` to everyone in `encryptKeys`, and to nobody else. `itemKey` is
 * the key of the item it goes in, and it opens in no other.
 */
export async function seal(itemKey: string, encryptKeys: readonly string[], text: Bytes): Promise<Bytes> {
  if (encryptKeys.length < 1 || encryptKeys.length > MAX_READERS) {
    throw new Error(`a private post has 1 to ${MAX_READERS} readers, with its author`);
  }
  return sealTo(ITEM, itemKey, encryptKeys, padItem(text));
}

/** The parts of sealed bytes. `head` is every byte before the salt, and `before` every byte before `sealed`. */
interface Parts {
  readonly commit: Bytes;
  readonly slots: readonly Bytes[];
  readonly salt: Bytes;
  readonly sealed: Bytes;
  readonly head: Bytes;
  readonly before: Bytes;
}

/** Splits sealed bytes into their parts. Throws `InvalidFile` if they cannot be that. Needs no key. */
export function partsOf(bytes: Bytes): Parts {
  const { count, padded, parts } = cut(bytes);
  if (count === 0) throw new InvalidFile("a private item has at least one reader");
  if (padded < LEAST_PADDED) throw new InvalidFile("a private item is cut short");
  let size = LEAST_PADDED;
  while (size < padded) size *= 2;
  if (size !== padded) throw new InvalidFile("a private item's sealed text is not padded to a power of two");
  return parts();
}

/** Where the parts of sealed bytes are, by their count. `padded` is how many bytes `sealed` holds without its tag. */
function cut(bytes: Bytes): { count: number; padded: number; parts: () => Parts } {
  const count = bytes[KEY_BYTES] ?? 0;
  const first = KEY_BYTES + 1;
  const salt = first + count * SLOT_BYTES;
  const sealed = salt + SALT_BYTES;
  return {
    count,
    padded: bytes.length - sealed - TAG_BYTES,
    parts: () => ({
      commit: bytes.slice(0, KEY_BYTES),
      slots: Array.from({ length: count }, (_, i) => bytes.slice(first + i * SLOT_BYTES, first + (i + 1) * SLOT_BYTES)),
      salt: bytes.slice(salt, sealed),
      sealed: bytes.slice(sealed),
      head: bytes.slice(0, salt),
      before: bytes.slice(0, sealed),
    }),
  };
}

export interface Opened {
  readonly text: Bytes;
  /** How many can open it, with the author. */
  readonly count: number;
  /** Seals another text in place of this one, for exactly the same readers. */
  again(text: Bytes): Promise<Bytes>;
}

/**
 * Opens what `seal` made for the item `itemKey`. Returns undefined when there
 * is no slot for this user. Throws `InvalidFile` when there is one, and the
 * rest is not as the format says.
 */
export async function open(itemKey: string, bytes: Bytes, encryption: Encryption): Promise<Opened | undefined> {
  const parts = partsOf(bytes);
  const opened = await openParts(ITEM, itemKey, parts, encryption);
  return (
    opened && {
      text: opened.text,
      count: parts.slots.length,
      again: (text) => sealAfter(ITEM, parts.head, opened.contentKey, itemKey, padItem(text)),
    }
  );
}

/** What `parts` hold, and the key that opened them. Undefined when there is no slot for this user. */
async function openParts(
  kind: Kind,
  itemKey: string,
  { commit, slots, salt, sealed, before }: Parts,
  encryption: Encryption,
): Promise<{ text: Bytes; contentKey: Bytes } | undefined> {
  for (const slot of slots) {
    const sent = slot.slice(0, ENCAPSULATED_BYTES);
    // For someone else's slot this gives a wrong key, and no error.
    const shared = await crypto.subtle.decapsulateBits(KEM, encryption.privateKey, sent).catch(() => undefined);
    if (shared === undefined) continue;
    const key = await slotKey(kind, new Uint8Array(shared), itemKey, sent, encryption.encryptKey);
    const contentKey = await decrypt(key, slot.slice(ENCAPSULATED_BYTES));
    if (contentKey === undefined) continue;
    if (toHex(await commitTo(kind, contentKey)) !== toHex(commit)) {
      throw new InvalidFile(`the readers of this ${kind.name} were not all given the same key`);
    }
    const padded = await decrypt(await postKey(kind, contentKey, salt, itemKey), sealed, before);
    if (padded === undefined) throw new InvalidFile(`this ${kind.name} was changed after it was sealed`);
    return { text: unpad(padded), contentKey };
  }
  return undefined;
}

// The private memory. See "Private memory" in docs/format.md.

/** What a memory holds more than. Nothing was sealed. The message says so. */
export class MemoryFull extends Error {}

/** What a memory has where an item has its key: the path of its file, then its `saved` header as it is in the file. */
const memoryKey = (publicKey: string, saved: string): string => `${publicKey}/${MEMORY_FILE}${saved}`;

/**
 * Seals the memory of `identity` to them alone: `saved` is the header of the
 * file it goes in, and it opens in no other. The encryption key comes from
 * their secret, and never from a profile.
 */
export async function sealMemory(identity: Identity, saved: string, text: Bytes): Promise<Bytes> {
  const steps = Math.ceil((LENGTH_BYTES + text.length) / MEMORY_STEP);
  if (steps > MOST_STEPS) {
    throw new MemoryFull(
      `your private memory would take ${text.length} bytes, and it holds at most ${MOST_STEPS * MEMORY_STEP - LENGTH_BYTES}`,
    );
  }
  const { encryptKey } = await encryptionOf(identity);
  return sealTo(MEMORY, memoryKey(identity.publicKey, saved), [encryptKey], pad(text, steps * MEMORY_STEP));
}

/** Splits a sealed memory into its parts. Throws `InvalidFile` if it cannot be one. Needs no key. */
export function memoryParts(bytes: Bytes): Parts {
  const { count, padded, parts } = cut(bytes);
  if (padded < MEMORY_STEP || padded > MOST_STEPS * MEMORY_STEP || padded % MEMORY_STEP !== 0) {
    throw new InvalidFile(`a private memory is not padded to 1 to ${MOST_STEPS} steps of ${MEMORY_STEP} bytes`);
  }
  if (count !== 1) throw new InvalidFile("a private memory has one reader");
  return parts();
}

/**
 * Opens what `sealMemory` made for `publicKey` with the header `saved`. Returns
 * undefined when it was not sealed to this user, and throws `InvalidFile` when
 * it was and is not as the format says.
 */
export async function openMemory(
  publicKey: string,
  saved: string,
  bytes: Bytes,
  encryption: Encryption,
): Promise<Bytes | undefined> {
  return (await openParts(MEMORY, memoryKey(publicKey, saved), memoryParts(bytes), encryption))?.text;
}

// Sealed files. See "Sealed files" in docs/format.md.

/** The key of a sealed file: 32 bytes in lowercase hex. */
export const FILE_KEY = new RegExp(`^[0-9a-f]{${KEY_BYTES * 2}}$`);

/** The key that encrypts a file. Each file key makes one, and is given to one file. */
const keyOfFile = (fileKey: Bytes): Promise<CryptoKey> => aesKey(fileKey, NO_SALT, label("nntp2 private file 1"));

/**
 * What a sealed file begins with, which ties it to one key: AES-GCM does not,
 * and someone can make bytes that open to two pictures with two keys.
 *
 * This and the key that encrypts both come from the file key by HKDF, with a
 * label for each. That is the "Generic Solution" in section 5.4 of Albertini
 * and others, "How to Abuse and Fix Authenticated Encryption Without Key
 * Commitment", USENIX Security 2022, whose example uses SHA-256 for both.
 * `commitTo`, for a private item, is a plain SHA-256 beside keys made with
 * HKDF. The paper's argument is not about that mix, so the user chose this for
 * a file, whose bytes stay for good.
 */
async function commitToFile(fileKey: Bytes): Promise<Bytes> {
  const bits = await crypto.subtle.deriveBits(
    { name: "HKDF", hash: "SHA-256", salt: NO_SALT, info: label("nntp2 private file commit 1") },
    await crypto.subtle.importKey("raw", fileKey, "HKDF", false, ["deriveBits"]),
    COMMIT_BYTES * 8,
  );
  return new Uint8Array(bits);
}

/** What an image of `length` bytes takes once padded, before the commit and the tag. */
export const paddedFileSize = (length: number): number => paddedSize(length, LEAST_PADDED_FILE);

/** The most bytes that a sealed file takes. */
export const MAX_SEALED_FILE_BYTES = COMMIT_BYTES + MOST_PADDED_FILE + TAG_BYTES;

/** Whether a sealed file can be `size` bytes long. */
export function isSealedFileSize(size: number): boolean {
  const padded = size - COMMIT_BYTES - TAG_BYTES;
  return padded >= LEAST_PADDED_FILE && padded <= MOST_PADDED_FILE && Number.isInteger(Math.log2(padded));
}

/**
 * Seals a file under a new key, and gives that key in hex. The key is made
 * here, and nobody can give one: it may never encrypt a second file.
 */
export async function sealFile(file: Bytes): Promise<{ key: string; bytes: Bytes }> {
  if (paddedFileSize(file.length) > MOST_PADDED_FILE) throw new Error("a file this large cannot be sealed");
  const fileKey = crypto.getRandomValues(new Uint8Array(KEY_BYTES));
  const commit = await commitToFile(fileKey);
  const sealed = await encrypt(await keyOfFile(fileKey), pad(file, paddedFileSize(file.length)), commit);
  return { key: toHex(fileKey), bytes: concat(commit, sealed) };
}

/** What `sealFile` sealed with `key`, or undefined when the key is another, or the bytes are not as they were. */
export async function openFile(key: string, bytes: Bytes): Promise<Bytes | undefined> {
  const fileKey = FILE_KEY.test(key) ? fromHex(key) : undefined;
  if (fileKey === undefined || !isSealedFileSize(bytes.length)) return undefined;
  const commit = bytes.slice(0, COMMIT_BYTES);
  if (toHex(await commitToFile(fileKey)) !== toHex(commit)) return undefined;
  const padded = await decrypt(await keyOfFile(fileKey), bytes.slice(COMMIT_BYTES), commit);
  if (padded === undefined) return undefined;
  try {
    return unpad(padded);
  } catch {
    // The length inside is wrong: its author's tool made it so.
    return undefined;
  }
}
