/**
 * The key file of a Google service account: reading it, and getting a token
 * with it that is good for an hour. The key signs here and is never sent.
 * No message has anything in it from the file, or its path. Node only.
 */
import { createPrivateKey, type KeyObject, sign } from "node:crypto";
import fs from "node:fs/promises";
import { isObject, saidIn } from "./host.ts";

/** Not a key file that can be used. Says why, with nothing of what is in it. */
export class BadKeyFile extends Error {}

export interface ServiceAccount {
  readonly email: string;
  readonly project: string;
  readonly key: KeyObject;
}

/** Where every key is used. The file has an address too, which could be anyone's. */
const TOKENS = "https://oauth2.googleapis.com/token";
const SCOPE = "https://www.googleapis.com/auth/firebase";
/** A key file has some 2 KB. */
const LARGEST = 64 * 1024;

export async function readKeyFile(file: string): Promise<ServiceAccount> {
  let text: string;
  try {
    const { size } = await fs.stat(file);
    if (size > LARGEST) throw new BadKeyFile("that file is too large to be the key file of a service account");
    text = await fs.readFile(file, "utf8");
  } catch (e) {
    if (e instanceof BadKeyFile) throw e;
    const code = e instanceof Error && "code" in e ? e.code : undefined;
    throw new BadKeyFile(code === "ENOENT" ? "there is no file at that path" : "the file at that path cannot be read");
  }
  const not = () => new BadKeyFile("that is not the key file of a service account, which Google gives as JSON");
  let given: unknown;
  try {
    given = JSON.parse(text);
  } catch {
    throw not();
  }
  if (!isObject(given) || given["type"] !== "service_account") throw not();
  const { client_email: email, project_id: project, private_key: pem } = given;
  if (typeof email !== "string" || typeof project !== "string" || typeof pem !== "string") throw not();
  let key: KeyObject;
  try {
    key = createPrivateKey(pem);
  } catch {
    throw new BadKeyFile("the key in that file cannot be read. Make another one");
  }
  if (key.asymmetricKeyType !== "rsa") throw not();
  return { email, project, key };
}

const part = (value: object): string => Buffer.from(JSON.stringify(value)).toString("base64url");

/** What Google is given for a token: who asks, for what and until when, signed with the key. */
export function assertion({ email, key }: ServiceAccount, at: Date): string {
  const now = Math.floor(at.getTime() / 1000);
  const claims = { iss: email, scope: SCOPE, aud: TOKENS, iat: now, exp: now + 3600 };
  const text = `${part({ alg: "RS256", typ: "JWT" })}.${part(claims)}`;
  return `${text}.${sign("RSA-SHA256", Buffer.from(text), key).toString("base64url")}`;
}

/** Gives a token for `account`, the same one until it is about to end. `howTo` is said when Google refuses the key. */
export function tokens(account: ServiceAccount, howTo: string): () => Promise<string> {
  let last: { readonly token: string; readonly until: number } | undefined;
  return async () => {
    if (last !== undefined && Date.now() < last.until) return last.token;
    let answer: Response;
    let text: string;
    const signed = assertion(account, new Date());
    try {
      answer = await fetch(TOKENS, {
        method: "POST",
        body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: signed }),
        redirect: "manual",
        signal: AbortSignal.timeout(30_000),
      });
      text = await answer.text();
    } catch {
      throw new Error("could not sign in to Google: this computer could not reach it");
    }
    if (!answer.ok) {
      // Each part too: two of them can be read by anyone, and have the address of the account.
      const said = saidIn(text, answer.status, [signed, ...signed.split("."), account.email]);
      throw new Error(`could not sign in to Google with the key file: it answered ${said}. ${howTo}`);
    }
    let given: unknown;
    try {
      given = JSON.parse(text);
    } catch {
      given = undefined;
    }
    if (!isObject(given) || typeof given["access_token"] !== "string") {
      throw new Error("could not sign in to Google with the key file: it gave no token");
    }
    const seconds = typeof given["expires_in"] === "number" ? given["expires_in"] : 3600;
    last = { token: given["access_token"], until: Date.now() + (seconds - 120) * 1000 };
    return last.token;
  };
}
