/**
 * The key that a place signs in with, by the name in its settings. One is kept
 * here, in `.env`. Another is found, and left where it is: a profile of
 * Amazon's command-line tool, which is read each time and copied nowhere.
 * Node only.
 */
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { howToSignIn, linesFor } from "./destination.ts";
import { isMissing } from "./files.ts";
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
