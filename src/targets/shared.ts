/** A bucket that someone else shares: what a refusal of the host means to whoever publishes there with a code. */
import { codeRefused } from "../placecode.ts";
import { HostRefusal } from "./s3.ts";
import type { Target } from "./target.ts";

/** Whether the host said no to the key itself, and not to a request made with a clock that is wrong. */
const refusesKey = (e: unknown): e is HostRefusal =>
  e instanceof HostRefusal && (e.status === 401 || e.status === 403) && e.code !== "RequestTimeTooSkewed";

/** `target`, which `by` shares, with a message that says whose place refused the key. `by` is as in `S3Settings`. */
export function sharedTarget(target: Target, by: string): Target {
  const refusal = (e: HostRefusal) =>
    new HostRefusal(`${codeRefused(by)}\nThe host said: ${e.message}`, e.code, e.status);
  async function said<T>(work: Promise<T>): Promise<T> {
    try {
      return await work;
    } catch (e) {
      throw refusesKey(e) ? refusal(e) : e;
    }
  }
  /** Whether the list, which the key may see, has no such file. */
  async function isMissing(file: string): Promise<boolean> {
    const slash = file.lastIndexOf("/");
    return !(await (slash === -1 ? target.top() : target.list(file.slice(0, slash)))).includes(file);
  }
  return {
    ...target,
    top: () => said(target.top()),
    list: (under) => said(target.list(under)),
    async get(file) {
      try {
        return await target.get(file);
      } catch (e) {
        // A key that may list only its own folder can get "no" for a file that is not there, in place of "not found".
        if (!refusesKey(e)) throw e;
        if (await said(isMissing(file))) return undefined;
        throw refusal(e);
      }
    },
    put: (file, bytes) => said(target.put(file, bytes)),
    delete: (file) => said(target.delete(file)),
  };
}
