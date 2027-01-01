/**
 * A code for a place: one line of text with which someone publishes in one
 * folder of a bucket that another person shares. It holds the key for that
 * folder, so it is a secret, and no message here has a part of it. Also the
 * words for whoever publishes with one. Runs in a browser.
 */
import { lineField, lineProblem } from "./connectionline.ts";
import { HANDLE, parseConnection } from "./profile.ts";
import { BadAddress, filesAt } from "./staticaddress.ts";
import { BadTarget, type GivenSettings, targetFrom } from "./targets/target.ts";

export interface PlaceCode {
  /** The `files+https` address that people read the folder at. */
  readonly address: string;
  readonly endpoint: string;
  readonly region: string;
  readonly bucket: string;
  /** What the name of every file starts with: the folder. */
  readonly prefix: string;
  readonly keyId: string;
  readonly secret: string;
  /** The whole `connection` line of the one who shares, when they have a profile. */
  readonly by?: string;
}

/** The text is no code that can be used, or no code can be made. The message says why, and has no part of it. */
export class BadCode extends Error {}

const START = "nntp2-place-";
const VERSION = "1";
/** The most characters of a code. */
const LONGEST = 4096;

/** Whether `given` can be the settings of a bucket, with right ones for the rest. */
function fits(given: GivenSettings): boolean {
  try {
    targetFrom({ endpoint: "https://s3.example.com", region: "auto", bucket: "posts", ...given });
    return true;
  } catch (e) {
    if (e instanceof BadTarget) return false;
    throw e;
  }
}

function isAddress(text: string): boolean {
  try {
    return !/\p{Cc}/u.test(text) && filesAt(text) !== undefined;
  } catch (e) {
    if (e instanceof BadAddress) return false;
    throw e;
  }
}

const LINE = "connection: ";
const isLine = (text: string): boolean =>
  text.startsWith(LINE) &&
  !/\p{Cc}/u.test(text) &&
  lineProblem(text) === undefined &&
  parseConnection(text.slice(LINE.length)) !== undefined;

/** As a sign-in in `.env` has to be. */
const isPlain = (text: string): boolean => /^[!-~]+$/.test(text) && !/['"`]/.test(text);

/** Each name in a code, in the order that they are written, with whether a value can be right. */
const SHAPES: Readonly<Record<keyof PlaceCode, (value: string) => boolean>> = {
  address: isAddress,
  // `targetFrom` also takes http on this computer.
  endpoint: (endpoint) => endpoint.startsWith("https://") && fits({ endpoint }),
  region: (region) => fits({ region }),
  bucket: (bucket) => fits({ bucket }),
  prefix: (prefix) => fits({ prefix }),
  keyId: isPlain,
  secret: isPlain,
  by: isLine,
};
const NAMES = Object.keys(SHAPES) as (keyof PlaceCode)[];

function checked(given: unknown): PlaceCode {
  if (typeof given !== "object" || given === null || Array.isArray(given)) throw new BadCode(DAMAGED);
  const all = given as Record<string, unknown>;
  // Not named in the message: it is a part of the code.
  if (Object.keys(all).some((name) => !(NAMES as string[]).includes(name))) {
    throw new BadCode("this code for a place has something in it that this version of nntp2 does not know");
  }
  for (const name of NAMES) {
    const value = all[name];
    if (value === undefined && name === "by") continue;
    if (value === undefined) throw new BadCode(`this code for a place has no "${name}"`);
    if (typeof value !== "string" || !SHAPES[name](value)) {
      throw new BadCode(`the "${name}" in this code for a place is not right`);
    }
  }
  return given as PlaceCode;
}

const DAMAGED = "this code for a place is damaged. Copy the whole of it again, or ask for a new one.";

/** The code for `place`. Throws `BadCode` for one that `readPlaceCode` would refuse. */
export function writePlaceCode(place: PlaceCode): string {
  const { address, endpoint, region, bucket, prefix, keyId, secret, by } = checked(place);
  const json = JSON.stringify({ address, endpoint, region, bucket, prefix, keyId, secret, by });
  const binary = Array.from(new TextEncoder().encode(json), (byte) => String.fromCharCode(byte)).join("");
  const text = btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
  const code = `${START}${VERSION}.${text}`;
  if (code.length > LONGEST) throw new BadCode(`a code for a place would be longer than ${LONGEST} characters`);
  return code;
}

/** What a code says. Spaces around it are left out. Throws `BadCode`. */
export function readPlaceCode(given: string): PlaceCode {
  const code = given.trim();
  if (code.length > LONGEST)
    throw new BadCode(`that is longer than ${LONGEST} characters, so it is no code for a place`);
  if (!code.startsWith(START)) throw new BadCode(`that is no code for a place. One starts with ${START}${VERSION}.`);
  const [, version, text] = /^([0-9]+)\.(.*)$/s.exec(code.slice(START.length)) ?? [];
  if (version === undefined || text === undefined) throw new BadCode(DAMAGED);
  if (version !== VERSION) {
    throw new BadCode(
      "this code for a place is of another version than this nntp2 reads. Update nntp2, or ask for a new one.",
    );
  }
  if (!/^[A-Za-z0-9_-]+$/.test(text)) throw new BadCode(DAMAGED);
  let value: unknown;
  try {
    const binary = atob(text.replaceAll("-", "+").replaceAll("_", "/"));
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    // Without the cause: what the parser says has some of the text in it.
    throw new BadCode(DAMAGED);
  }
  return checked(value);
}

/** The handle in the `connection` line of whoever shares a place, or undefined when that is not known. */
export function sharerOf(by: string): string | undefined {
  const handle = lineField(by, "handle");
  return HANDLE.test(handle) ? handle : undefined;
}

/** What whoever publishes in a shared place should know. `by` is the line of the one who shares, or empty. */
export const sharedPlaceNote = (by: string): string =>
  `A place that ${sharerOf(by) ?? "someone"} shares. They pay for it, can see who fetches your files, and can remove them.`;

/** Said when the host no longer takes the key of a shared place. */
export const codeRefused = (by: string): string =>
  `${sharerOf(by) ?? "Someone"}'s place no longer takes your code. Ask them for a new one, or move to a place of your own.`;

/** What to do with a new code. */
export const NEW_CODE = 'A new code for the same place goes in with "nntp2 repository join".';
