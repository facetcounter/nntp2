/**
 * A host that takes a whole site at once, as a version: it is sent the hash of
 * every file, says which it lacks, and shows the new version in one step. It
 * decides nothing about what is published: `src/own/site.ts` does. Node only.
 *
 * Firebase Hosting is the one there is. Netlify is of this kind too, and was
 * built and taken out in December 2026: what it costs grows with each publish.
 * Every production deploy is 15 credits on every plan, and reading uses the
 * same credits: 20 for each GB, and 2 for 10,000 requests. Free has 300 a
 * month, with no way to add more, so at most 20 publishes. Personal, for $9, has
 * 1,000, about 66 publishes, and Pro, for $20, has 3,000, which is 200. Read on
 * 2026-12-24 at
 * https://docs.netlify.com/manage/accounts-and-billing/billing/billing-for-credit-based-plans/credit-based-pricing-plans/
 * See "Left out" in docs/plans/done/deploy-hosts.md.
 */

/** A file as the host wants it: what it is sent, and the hash that names it. */
export interface Packed {
  readonly hash: string;
  readonly body: Uint8Array<ArrayBuffer>;
}

/** A version that was started, and that nobody gets yet. */
export interface Version {
  readonly id: string;
  /** The hashes of the files that the host lacks. */
  readonly needs: readonly string[];
  /** Where those go, when the host says so. */
  readonly uploadTo?: string;
}

/** A version that is at the host. */
export interface Kept {
  readonly id: string;
  /** Whether nntp2 made it, by the mark that it gives each one it starts. */
  readonly ours: boolean;
}

/** One site at such a host. Every path is relative to the site, with `/` between its parts. */
export interface SiteHost {
  /** What people call the host, such as "Firebase Hosting". */
  readonly name: string;
  /** The page where a person can see and delete the versions. */
  readonly page: string;
  /** Always the same for the same bytes. */
  pack(bytes: Uint8Array): Packed;
  /** The id of the version that people get now. Undefined when they get none, as at a new site or one that is turned off. */
  live(): Promise<string | undefined>;
  /** The path of every file that people get now. */
  shows(): Promise<string[]>;
  /**
   * Starts a version with the hash of each path, marked as nntp2's. Leaves none behind when it fails, or says so.
   */
  start(files: ReadonlyMap<string, string>): Promise<Version>;
  /** Sends one of the files that `version` needs. */
  send(version: Version, file: string, packed: Packed): Promise<void>;
  /** Makes `version`, which needs no more, the one that people get. Throws when it is not. */
  show(version: Version): Promise<void>;
  /** Every version that is still there, whoever made it. */
  versions(): Promise<Kept[]>;
  /** Deletes a version. One that is not there is no error. */
  drop(id: string): Promise<void>;
}

/** Deletes the version `id`, which failed with `e` before people got it, and gives the error to throw. */
export async function givenUp(host: Pick<SiteHost, "live" | "drop" | "page">, id: string, e: unknown): Promise<Error> {
  const error = e instanceof Error ? e : new Error(String(e));
  try {
    if ((await host.live()) === id) return error;
    await host.drop(id);
    return error;
  } catch {
    return new Error(`${error.message}. The version that was started is still there. Delete it at ${host.page}`, {
      cause: e,
    });
  }
}

/** How long one request may take, in milliseconds. A file is 8 MB at most, and several go at once. */
const LONGEST = 10 * 60_000;
/** How long to wait before each time that a request is tried again, in milliseconds. */
const AGAIN = [500, 2000, 5000];

export interface Request {
  readonly method: "GET" | "POST" | "PATCH" | "DELETE";
  readonly url: string;
  readonly json?: unknown;
  readonly bytes?: Uint8Array<ArrayBuffer>;
}

/** Sends a request, and gives the JSON of the answer. Undefined: the host has no such thing (404). `what` says what it is for. */
export type Ask = (what: string, request: Request) => Promise<Record<string, unknown> | undefined>;

/** The host understood, and said no. Asking again changes nothing. */
class Refusal extends Error {}

/**
 * Asks a host over HTTPS. `token` gives what signs in, and goes in no message:
 * a host can say what it was sent. Follows no redirect, which would give the
 * token to another address. `howTo` is said when the sign-in was refused.
 */
export function asker(name: string, token: () => Promise<string>, howTo: string): Ask {
  return async (what, { method, url, json, bytes }) => {
    if (new URL(url).protocol !== "https:") throw new Error(`could not ${what}: ${name} is asked over HTTPS only`);
    const secret = await token();
    const fail = (problem: string) => new Error(`could not ${what}: ${problem.replaceAll(secret, "…")}`);
    const body = bytes ?? (json === undefined ? undefined : JSON.stringify(json));
    for (let tries = 0; ; tries++) {
      let problem: string;
      try {
        const answer = await fetch(url, {
          method,
          headers: {
            accept: "application/json",
            authorization: `Bearer ${secret}`,
            "user-agent": "nntp2",
            ...(body === undefined
              ? {}
              : { "content-type": bytes === undefined ? "application/json" : "application/octet-stream" }),
          },
          ...(body === undefined ? {} : { body }),
          redirect: "manual",
          signal: AbortSignal.timeout(LONGEST),
        });
        const text = await answer.text();
        if (answer.ok) return parsed(text);
        if (answer.status === 404) return undefined;
        problem = `${name} answered ${saidIn(text, answer.status, [secret])}`;
        if (answer.status === 401 || answer.status === 403) throw new Refusal(`${problem}. ${howTo}`);
        if (answer.status < 500 && answer.status !== 429) throw new Refusal(problem);
      } catch (e) {
        if (e instanceof Refusal) throw fail(e.message);
        if (e instanceof NotJson) throw fail(`${name} did not answer as its API does`);
        problem = `${name} could not be reached, or stopped half way`;
      }
      const wait = AGAIN[tries];
      if (wait === undefined) throw fail(problem);
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
  };
}

class NotJson extends Error {}

/** The error of `JSON.parse` quotes the text, so it goes no further. */
function parsed(text: string): Record<string, unknown> {
  if (text.trim() === "") return {};
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new NotJson();
  }
  return isObject(value) ? value : {};
}

/** What a host said, without any of `secrets`, and then cut: one that was cut first would not be found. */
export function without(secrets: readonly string[], said: string): string {
  let text = said;
  for (const secret of secrets) text = text.replaceAll(secret, "…");
  return text.slice(0, 300).replace(/\.$/, "");
}

/** The status, and what the host says about it, without `secrets`. Google says it in `error`. */
export function saidIn(text: string, status: number, secrets: readonly string[]): string {
  let value: Record<string, unknown> = {};
  try {
    value = parsed(text);
  } catch {
    // A page, and not an answer of the API.
  }
  const said = isObject(value["error"]) ? value["error"]["message"] : (value["error_description"] ?? value["error"]);
  return typeof said === "string" && said !== "" ? `${status}: ${without(secrets, said)}` : `${status}`;
}

export const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** The objects in a list that a host gave. */
export const objectsIn = (value: unknown): Record<string, unknown>[] =>
  Array.isArray(value) ? value.filter(isObject) : [];

/** The text in the field `name`. Throws when there is none, which the API always gives. */
export function textIn(value: Record<string, unknown>, name: string, host: string): string {
  const text = value[name];
  if (typeof text !== "string" || text === "") throw new Error(`${host} did not answer as its API does: no ${name}`);
  return text;
}
