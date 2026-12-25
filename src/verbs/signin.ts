/**
 * The sign-ins: the tokens for git hosts, the keys for buckets and the key
 * files for Firebase Hosting that nntp2 publishes with. They are in `.env`, and
 * nothing here gives one back. The user's private key is no sign-in, and is
 * refused as one.
 */
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { CannotChange, changeEnvFile, type Lines } from "../dotenv.ts";
import { BadKeyFile, readKeyFile } from "../deploys/googlekey.ts";
import { linesFor } from "../destination.ts";
import { isMissing } from "../files.ts";
import { BadTokens, hostTokens, tokenHosts } from "../git.ts";
import { TOKEN_HOST } from "../githubaddress.ts";
import { findProfiles } from "../signins.ts";
import { BadTarget, siteSignIn } from "../targets/target.ts";
import type { FoundSignIns, SignIn, SignIns } from "../views.ts";
import { field, nothing, onlyFields, stringField, trimmedField } from "./input.ts";
import { defineVerb, type Paths, Refused, refusing } from "./verb.ts";

/** What `sign-in set` takes: one of the kinds of sign-in. Each has its lines in `.env`, from `linesOf`. */
export type SignInRequest =
  | { readonly host: string; readonly token: string }
  | { readonly name: string; readonly keyId: string; readonly secret: string }
  | { readonly firebase: string; readonly keyFile: string };

/** The line for the token of `host`. */
const tokenLine = (host: string) => linesFor({ host })[0]!;
const keyLines = (name: string) => linesFor({ name }) as readonly [string, string];

/** What goes on each line for `given`, where `now` is what `.env` has. */
function linesOf(given: SignInRequest, now: Readonly<Record<string, string | undefined>>): Lines {
  if ("host" in given) {
    const { host, token } = given;
    const line = tokenLine(host);
    if (host === "github.com") return { [line]: token };
    // One in its place, and the others as they are.
    const all = hostTokens({ [line]: now[line] }).set(host, token);
    return { [line]: [...all].map(([of, its]) => `${of}=${its}`).join(" ") };
  }
  if ("firebase" in given) return { [linesFor(given)[0]!]: given.keyFile };
  const [id, secret] = keyLines(given.name);
  return { [id]: given.keyId, [secret]: given.secret };
}

/** The names of the lines for `given`, and the values it has. */
const partsOf = (given: SignInRequest): { lines: readonly string[]; values: readonly string[] } =>
  "host" in given
    ? { lines: [tokenLine(given.host)], values: [given.token] }
    : "firebase" in given
      ? { lines: linesFor(given), values: [given.keyFile] }
      : { lines: keyLines(given.name), values: [given.keyId, given.secret] };

/** The value in the field `name`, which goes on `line`. What is refused is never in the message. */
export function valueField(given: unknown, name: string, line: string): string {
  const value = trimmedField(given, name);
  if (value === undefined) throw new Refused(`${line}: nothing was given for it. Nothing was kept.`);
  if (!/^[!-~]+$/.test(value) || /['"`]/.test(value)) {
    throw new Refused(
      `${line}: there is a space, a line break, a quote or a special letter in what was given. Copy it again. Nothing was kept.`,
    );
  }
  return value;
}

/** The name of a sign-in for a site. */
function siteName(given: unknown): string {
  try {
    return siteSignIn(stringField(given, "firebase"));
  } catch (e) {
    throw e instanceof BadTarget ? new Refused(e.message, { cause: e }) : e;
  }
}

/** The path of a key file, whole. A path can have a space or a letter of any language in it. */
function pathField(given: unknown, line: string): string {
  // Finder and a terminal put quotes around a path that they copy.
  const typed = (trimmedField(given, "keyFile") ?? "").replace(/^(['"])(.*)\1$/, "$2");
  if (typed === "") throw new Refused(`${line}: nothing was given for it. Nothing was kept.`);
  const file = /^~[\\/]/.test(typed) ? path.join(os.homedir(), typed.slice(2)) : typed;
  if (/[\p{Cc}']/u.test(file) || !path.isAbsolute(file)) {
    throw new Refused(
      `${line}: give the whole path of the key file, from the top of the disk, with no line break or quote in it. Nothing was kept.`,
    );
  }
  return file;
}

/** Keeps a sign-in in `.env`, in place of one that is there, and signs in with it from now on. */
export const signInSet = defineVerb<SignInRequest, SignIns>({
  thing: "sign-in",
  action: "set",
  changes: true,
  publishes: "nothing",
  input(given) {
    if (field(given, "host") !== undefined) {
      onlyFields(given, "host", "token");
      const host = stringField(given, "host")!;
      // Not repeated in the message: it can be a token in the wrong place.
      if (!TOKEN_HOST.test(host)) {
        throw new Refused('"host" must be the name of a git host in lower case, such as codeberg.org, and no more');
      }
      return { host, token: valueField(given, "token", tokenLine(host)) };
    }
    if (field(given, "firebase") !== undefined) {
      onlyFields(given, "firebase", "keyFile");
      const firebase = siteName(given);
      return { firebase, keyFile: pathField(given, linesFor({ firebase })[0]!) };
    }
    onlyFields(given, "name", "keyId", "secret");
    const name = stringField(given, "name") ?? "S3";
    if (!/^[A-Z][A-Z0-9_]*$/.test(name)) {
      throw new Refused('the name of a key is capital letters, digits and "_", such as S3');
    }
    const [id, secret] = keyLines(name);
    return { name, keyId: valueField(given, "keyId", id), secret: valueField(given, "secret", secret) };
  },
  async run(paths, given) {
    const { root, startEnv } = placesOf(paths);
    const { lines, values } = partsOf(given);
    // Even when it is empty: `loadSecrets` goes by the same rule.
    const fixed = lines.find((line) => startEnv[line] !== undefined);
    if (fixed !== undefined) {
      throw new Refused(
        `${fixed} is set in the environment that nntp2 was started with, which wins over .env. Nothing was kept. ` +
          "Change it there, or take it out there and start nntp2 again.",
      );
    }
    await refuseOwnKey(paths, values, lines);
    if ("firebase" in given) {
      await readKeyFile(given.keyFile).catch((e: unknown) => {
        if (!(e instanceof BadKeyFile)) throw e;
        throw new Refused(`${lines[0]}: ${e.message}. Nothing was kept.`, { cause: e });
      });
    }
    try {
      await refusing(
        changeEnvFile(path.join(root, ".env"), (now) => linesOf(given, now)),
        CannotChange,
      );
    } catch (e) {
      if (!(e instanceof BadTokens)) throw e;
      throw new Refused(`${e.message} Mend that line by hand first. Nothing was kept.`, { cause: e });
    }
    return signInsOf(startEnv);
  },
});

/** The profiles that Amazon's command-line tool has on this computer, by name alone. Looks only when the user asks. */
export const signInFind = defineVerb<void, FoundSignIns>({
  thing: "sign-in",
  action: "find",
  changes: false,
  input: nothing,
  run: async () => ({ found: await findProfiles() }),
});

/** The sign-ins that nntp2 has, by the names of their lines, and no part of any value. */
export const signInList = defineVerb<void, SignIns>({
  thing: "sign-in",
  action: "list",
  changes: false,
  input: nothing,
  run: (paths) => Promise.resolve(signInsOf(placesOf(paths).startEnv)),
});

/**
 * Refuses the user's own private key among `values`, each of which is for the one of `lines` at its place. Call it
 * before any of them is sent anywhere.
 */
export async function refuseOwnKey(paths: Paths, values: readonly string[], lines: readonly string[]): Promise<void> {
  const own = await ownSecret(paths.keyFile);
  const at = values.findIndex((value) => value.toLowerCase() === own);
  if (at === -1) return;
  throw new Refused(
    `${lines[at] ?? lines[0]}: that is your own private key, which is never given to anyone. Nothing was kept.`,
  );
}

export function placesOf({ root, startEnv }: Paths): Required<Pick<Paths, "root" | "startEnv">> {
  if (root === undefined || startEnv === undefined) {
    throw new Error("the verbs of sign-in need the directory of the code and the environment at the start");
  }
  return { root, startEnv };
}

/** The user's private key as its file has it, or undefined when there is none yet. */
async function ownSecret(keyFile: string): Promise<string | undefined> {
  try {
    return (await fs.readFile(keyFile, "utf8")).trim().toLowerCase();
  } catch (e) {
    if (isMissing(e)) return undefined;
    throw e;
  }
}

const SIGN_IN_LINE = /^NNTP2_(GITHUB_TOKEN|HOST_TOKENS|[A-Z][A-Z0-9_]*_(KEY_ID|SECRET|KEY_FILE))$/;

/** What is there to sign in with now. A key with only one of its lines is none. */
function signInsOf(startEnv: Readonly<NodeJS.ProcessEnv>, env: NodeJS.ProcessEnv = process.env): SignIns {
  const kept = (lines: readonly string[]): Pick<SignIn, "lines" | "from"> => ({
    lines,
    from: lines.some((line) => startEnv[line] !== undefined) ? "environment" : ".env",
  });
  const hosts = [...tokenHosts(env)].map((host) => ({ host, ...kept([tokenLine(host)]) }));
  const keys = Object.keys(env)
    .sort()
    .flatMap((id) => /^NNTP2_([A-Z][A-Z0-9_]*)_KEY_ID$/.exec(id)?.[1] ?? [])
    .filter((name) => keyLines(name).every((line) => env[line]))
    .map((name) => ({ name, ...kept(keyLines(name)) }));
  const sites = Object.keys(env)
    .sort()
    .flatMap((line) => (env[line] ? (/^NNTP2_([A-Z][A-Z0-9_]*)_KEY_FILE$/.exec(line)?.[1] ?? []) : []))
    .map((firebase) => ({ firebase, ...kept(linesFor({ firebase })) }));
  const fixed = Object.keys(startEnv)
    .filter((line) => startEnv[line] !== undefined && SIGN_IN_LINE.test(line))
    .sort();
  return { signIns: [...hosts, ...keys, ...sites], ...(fixed.length > 0 ? { fixed } : {}), ...problemOf(env) };
}

function problemOf(env: NodeJS.ProcessEnv): Pick<SignIns, "problem"> {
  try {
    hostTokens(env);
    return {};
  } catch (e) {
    if (!(e instanceof BadTokens)) throw e;
    return { problem: e.message };
  }
}
