/**
 * What `repository connect` made and did not finish with, so that connecting
 * again goes on with the same bucket. It is in one file beside `me/`, because
 * the first connection comes before there is a `me/`. Losing it loses nothing
 * but that: a second bucket is made. It has no key in it. Also how far the
 * connection that runs now has got, which only this process knows. Node only.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { isMissing } from "../files.ts";
import { holdingLock } from "../own/lock.ts";
import type { Check, ConnectSteps } from "../views.ts";
import { type ConnectHost, isConnectHost } from "./hosts.ts";

/** A bucket that was made, or was about to be, with the settings of the place that it is for. */
export interface Try {
  readonly host: ConnectHost;
  readonly region: string;
  readonly bucket: string;
  /** None until it is kept: a host that makes the key gives it only after it made the bucket's storage. */
  readonly signIn?: string;
}

const fileFor = (meDir: string) => `${path.resolve(meDir)}.connecting`;

export async function readTries(meDir: string): Promise<Try[]> {
  let given: unknown;
  try {
    given = JSON.parse(await fs.readFile(fileFor(meDir), "utf8"));
  } catch (e) {
    if (isMissing(e) || e instanceof SyntaxError) return [];
    throw e;
  }
  const isText = (value: unknown) => typeof value === "string";
  return (Array.isArray(given) ? (given as Partial<Try>[]) : []).filter(
    (one): one is Try =>
      isText(one.host) &&
      isConnectHost(one.host) &&
      isText(one.region) &&
      isText(one.bucket) &&
      (one.signIn === undefined || isText(one.signIn)),
  );
}

/** Puts `tries` in place of those that are there. With none, the file goes. */
export async function keepTries(meDir: string, tries: readonly Try[]): Promise<void> {
  const file = fileFor(meDir);
  if (tries.length === 0) return fs.rm(file, { force: true });
  await fs.mkdir(path.dirname(file), { recursive: true });
  const beside = `${file}.new`;
  await fs.writeFile(beside, `${JSON.stringify(tries, null, 2)}\n`);
  await fs.rename(beside, file);
}

const steps = new Map<string, Check[]>();

/** The steps of the connection that runs for `meDir`, or of the last one. */
export const stepsOf = (meDir: string): ConnectSteps => ({ checks: steps.get(path.resolve(meDir)) ?? [] });

/**
 * Runs `work`, which says each step as it is done. Throws `Busy` at once when another runs for the same `meDir`, here or
 * in another program: each would make a bucket. It does not wait, because after the other one this would be a move.
 */
export async function inSteps<T>(meDir: string, work: (done: (check: Check) => void) => Promise<T>): Promise<T> {
  const key = path.resolve(meDir);
  await fs.mkdir(path.dirname(key), { recursive: true });
  return holdingLock(
    `${fileFor(meDir)}.lock`,
    "you are connecting an account already, in the app or with a command. Wait until that ends.",
    async () => {
      const checks: Check[] = [];
      steps.set(key, checks);
      return work((check) => checks.push(check));
    },
    0,
  );
}
