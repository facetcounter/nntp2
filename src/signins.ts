/**
 * The key that a place signs in with, by the name in its settings. One is kept
 * here, in `.env`. Another is found, and left where it is: a profile of
 * Amazon's command-line tool, which is read each time and copied nowhere. For
 * the verbs of `guest` alone, that tool is asked for the key. Node only.
 */
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { howToSignIn, linesFor } from "./destination.ts";
import { isMissing } from "./files.ts";
import type { GuestHostName } from "./guests/hosts.ts";
import type { S3Key } from "./targets/s3.ts";
import { AWS_PROFILE, BadTarget, profileOf } from "./targets/target.ts";
import type { FoundSignIn } from "./views.ts";

const ID = "aws_access_key_id";
const SECRET = "aws_secret_access_key";

/** The key of the sign-in called `name`. Throws `BadTarget` when it is missing or cannot be used, and says which line or why. */
export async function keyOf(name: string, env: NodeJS.ProcessEnv = process.env): Promise<S3Key> {
  const profile = profileOf(name);
  if (profile !== undefined) return keyOfProfile(profile);
  const lines = linesFor({ name });
  const missing = lines.filter((line) => !env[line]);
  if (missing.length > 0) {
    throw new BadTarget(`the sign-in for the bucket is missing: ${missing.join(" and ")}. ${howToSignIn({ name })}`);
  }
  return { id: env[lines[0]!]!, secret: env[lines[1]!]! };
}

/** The files of Amazon's tool. The home directory is looked up each time, so that a test can have its own. */
const credentials = () => path.join(os.homedir(), ".aws", "credentials");
const settings = () => path.join(os.homedir(), ".aws", "config");

/** Every line of the file at `file` that sets something, with the section it is in. None when there is no such file. */
async function linesIn(file: string): Promise<{ section: string; name: string; value: string }[]> {
  let text: string;
  try {
    text = await fs.readFile(file, "utf8");
  } catch (e) {
    if (isMissing(e)) return [];
    // With no more than the name of the file: whatever went wrong, nothing in it is in a message.
    throw new BadTarget(`${file} cannot be read`, { cause: e });
  }
  let section = "";
  /** How far in the setting above starts, in this section. */
  let above: number | undefined;
  return text.split(/\r?\n/).flatMap((line) => {
    const start = line.search(/\S/);
    if (start === -1 || /^\s*[#;]/.test(line)) return [];
    // One that starts further in goes on with the setting above it, as Amazon's tool reads it.
    if (above !== undefined && start > above) return [];
    const head = /^\s*\[\s*([^\]]*?)\s*\]/.exec(line);
    if (head !== null) {
      section = head[1]!;
      above = undefined;
      // A profile with nothing in it is one too.
      return [{ section, name: "", value: "" }];
    }
    above = start;
    const set = /^\s*([^\s=][^=]*?)\s*=\s*(.*?)\s*$/.exec(line);
    return set === null || section === "" ? [] : [{ section, name: set[1]!.toLowerCase(), value: set[2]! }];
  });
}

/** Why a profile that sets `names` cannot be used, or undefined when it can. */
function problemWith(names: ReadonlySet<string>): string | undefined {
  if (names.has("aws_session_token")) return "it is for a short time only, and nntp2 needs one that lasts";
  if (names.has(ID) && names.has(SECRET)) return undefined;
  const has = (start: string) => [...names].some((name) => name.startsWith(start));
  if (has("sso_")) return "it signs in through a page of Amazon in the browser";
  if (has("role_arn")) return "it signs in as a role";
  if (has("credential_process")) return "it asks another program for its key";
  return "it has no key id and secret in the file credentials";
}

/** The profiles of Amazon's tool on this computer, by name, with why one cannot be used. Holds on to no value. */
export async function findProfiles(): Promise<FoundSignIn[]> {
  const found = new Map<string, Set<string>>();
  const note = (profile: string, name: string) => found.set(profile, (found.get(profile) ?? new Set()).add(name));
  for (const { section, name, value } of await linesIn(credentials())) note(section, value === "" ? "" : name);
  for (const { section, name } of await linesIn(settings())) {
    const profile = section === "default" ? section : /^profile\s+(.+)$/.exec(section)?.[1];
    // A key id and a secret work only in the other file.
    if (profile !== undefined) note(profile, name === ID || name === SECRET ? "" : name);
  }
  return [...found].map(([name, names]) => {
    const signIn = `${AWS_PROFILE}${name}`;
    const problem =
      profileOf(signIn) === undefined ? "nntp2 cannot use a name with a space or a sign in it" : problemWith(names);
    return { signIn, name, ...(problem === undefined ? {} : { problem }) };
  });
}

async function keyOfProfile(profile: string): Promise<S3Key> {
  const lines = (await linesIn(credentials())).filter(({ section }) => section === profile);
  const problem =
    lines.length === 0
      ? `it is not in ${credentials()}`
      : problemWith(new Set(lines.filter(({ value }) => value !== "").map(({ name }) => name)));
  if (problem !== undefined) {
    throw new BadTarget(`the profile ${profile} of Amazon's command-line tool cannot be used: ${problem}.`);
  }
  // The last one wins, as in Amazon's tool.
  const last = (wanted: string) => lines.findLast(({ name }) => name === wanted)!.value;
  return { id: last(ID), secret: last(SECRET) };
}

/**
 * The key that Amazon's tool signs in with for the profile that `signIn` names, of any kind, with its token when it
 * lasts a short time. For the verbs of `guest` alone, which use it once: a place needs a key that lasts. `host` is where
 * the key is for, and decides only what to do when there is none. Nothing that the tool prints is in a message. Throws
 * `BadTarget`.
 */
export async function keyFromTool(signIn: string, host: GuestHostName): Promise<S3Key> {
  const profile = profileOf(signIn);
  // The tool would take one that starts with "-" for an option.
  if (profile === undefined || profile.startsWith("-")) {
    throw new BadTarget("nntp2 cannot use a profile with a name like that. Paste a key id and a secret.");
  }
  // The secrets that nntp2 has are no business of another program.
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith("NNTP2_")));
  const args = ["configure", "export-credentials", "--profile", profile, "--format", "process"];
  const printed = await new Promise<string | Error>((resolve) => {
    const child = execFile("aws", args, { env, timeout: 60_000 }, (error, stdout) => resolve(error ?? stdout));
    child.stdin?.end();
  });
  if (printed instanceof Error && "code" in printed && printed.code === "ENOENT") {
    throw new BadTarget(
      "Amazon's command-line tool, aws, is not on this computer. Install it and sign in with it, or paste a key id and a secret.",
    );
  }
  const key = typeof printed === "string" ? keyIn(printed) : undefined;
  if (key !== undefined) return key;
  const first =
    host === "aws"
      ? `Sign in with that tool first, such as with "aws login --profile ${profile}" or "aws sso login --profile ${profile}"`
      : `Put the key id and the key in it first, with "aws configure --profile ${profile}"`;
  // Without a cause, which would have what the tool printed.
  throw new BadTarget(
    `Amazon's command-line tool gave no key for the profile ${profile}. ${first}, or paste a key id and a secret. ` +
      "An older version of the tool cannot give one: update it.",
  );
}

/** The key in what the tool printed, or undefined when there is none. */
function keyIn(text: string): S3Key | undefined {
  let given: Record<string, unknown> | null;
  try {
    given = JSON.parse(text) as Record<string, unknown> | null;
  } catch {
    return undefined;
  }
  const { AccessKeyId: id, SecretAccessKey: secret, SessionToken: token } = given ?? {};
  // Each goes in a header.
  const isPlain = (value: unknown): value is string => typeof value === "string" && /^[!-~]+$/.test(value);
  if (!isPlain(id) || !isPlain(secret) || !(token === undefined || token === null || isPlain(token))) return undefined;
  return { id, secret, ...(token ? { token } : {}) };
}
