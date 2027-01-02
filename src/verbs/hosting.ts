/**
 * What the user has set up at a host to host guests: at Backblaze a bucket
 * that nntp2 made, and a key of nntp2's own. The master application key that
 * it takes once is a variable of that one call, and goes nowhere else.
 */
import { ConnectError, waitFor } from "../connect/host.ts";
import { type HostingAccount, hostingAt, type HostingKey, KeyRefused, mayBeLeft } from "../guests/backblaze.ts";
import { LEFT_AT_BACKBLAZE } from "../guests/hosts.ts";
import {
  CannotKeep,
  changingKept,
  isNew,
  type Kept,
  keptFile,
  readKept,
  removeKept,
  writeKept,
} from "../guests/kept.ts";
import type { S3Key } from "../targets/s3.ts";
import type { Hosting, HostingQuestion } from "../views.ts";
import { asking, hostingDirOf, keyFields, keyOfKept, refusePasted } from "./guest.ts";
import { flagField, onlyFields, trimmedField } from "./input.ts";
import { defineVerb, NotFound, type Paths, Refused } from "./verb.ts";

/** The one host that nntp2 sets up. */
const HOST = "backblaze";

/** Refuses any other host. At Amazon a bucket of the user's is taken as it is. */
function checkHost(input: unknown): void {
  if (trimmedField(input, "host") === HOST) return;
  throw new Refused(`hosting is set up at ${HOST} alone. At aws, "nntp2 guest create" takes a bucket that you have.`);
}

const viewOf = (dir: string, kept: Kept | undefined, notes: readonly string[] = []): Hosting => ({
  ...(kept === undefined
    ? {}
    : {
        setUp: {
          host: HOST,
          bucket: kept.bucket,
          address: kept.address,
          keyName: kept.name,
          file: keptFile(dir),
        },
      }),
  ...(notes.length === 0 ? {} : { note: notes.join(" ") }),
});

/** Makes a public bucket and a key of nntp2's own at Backblaze, with a master application key that is not kept. */
export const hostingCreate = defineVerb<S3Key, Hosting>({
  thing: "hosting",
  action: "create",
  changes: true,
  publishes: "nothing",
  input(input) {
    onlyFields(input, "host", "keyId", "secret");
    checkHost(input);
    return keyFields(input);
  },
  run: (paths, master) => asking(create(paths, master)),
});

async function create(paths: Paths, master: S3Key): Promise<Hosting> {
  await refusePasted(paths, HOST, master);
  const dir = hostingDirOf(paths);
  // One that is broken is found before anything is sent.
  await readKept(dir);
  const account = hostingAt(master);
  await account.checkMaster();
  const accountId = await account.id();
  return changingKept(dir, async () => {
    const before = await readKept(dir);
    if (before !== undefined && before.accountId !== accountId) {
      throw new Refused(
        "hosting is set up on this computer with another Backblaze account. Nothing was changed. To use this one, " +
          'take the other away first, with "nntp2 hosting remove backblaze" or "Take the sign-in away" in the app.',
      );
    }
    const bucket = await account.bucket();
    const shown =
      bucket.wasPrivate &&
      `The bucket ${bucket.name} was private, and is public again: everyone can read what is in it.`;
    const key = await alsoSaying(shown, () => account.makeKey());
    const kept: Kept = {
      accountId,
      keyId: key.id,
      key: key.secret,
      name: key.name,
      bucket: bucket.name,
      bucketId: bucket.id,
      address: bucket.address,
      made: new Date().toISOString(),
    };
    await alsoSaying(shown, () => keepOrDelete(dir, kept, account, key));
    const notes = [
      shown,
      // Before the wait: whoever stops it then would leave a key that only the older file named.
      before !== undefined && (await endOlder(account, before)),
      await othersThere(account, [key.id, ...(before === undefined ? [] : [before.keyId])]),
      !(await works(kept)) && "Backblaze does not take the new key yet. Try again in a few minutes.",
    ].filter((note) => note !== false);
    return viewOf(dir, kept, notes);
  });
}

/** Has an error of `work` say `more` too, which is true whatever came of it. */
async function alsoSaying<T>(more: string | false, work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (e) {
    if (more === false || !(e instanceof ConnectError || e instanceof CannotKeep)) throw e;
    throw new ConnectError(`${e.message} ${more}`, { cause: e });
  }
}

/**
 * What to tell the user of other keys of nntp2's in the account. A set-up that was stopped leaves one. Another computer can
 * be using one, so none is deleted here.
 */
async function othersThere(account: HostingAccount, ids: readonly string[]): Promise<string | false> {
  const pages = `in Backblaze's pages under "Application Keys"`;
  let names: readonly string[];
  try {
    names = await account.otherKeys(ids);
  } catch (e) {
    if (!(e instanceof ConnectError)) throw e;
    return `nntp2 could not look whether the account has other keys called nntp2-hosting-. You can, ${pages}.`;
  }
  if (names.length === 0) return false;
  return (
    `The account has more keys that nntp2 made for itself: ${names.join(", ")}. Each can do anything there. Delete those ` +
    `that no other computer of yours uses, ${pages}.`
  );
}

/** Writes the file. Without it nobody has the key, so it is deleted when that fails. */
async function keepOrDelete(dir: string, kept: Kept, account: HostingAccount, key: HostingKey): Promise<void> {
  try {
    await writeKept(dir, kept);
  } catch (e) {
    const why = e instanceof Error && "code" in e ? String(e.code) : "the system refused it";
    const isGone = await account.deleteKey(key.id, true).then(
      () => true,
      () => false,
    );
    throw new CannotKeep(
      `the key could not be written to ${keptFile(dir)}: ${why}. ` +
        (isGone ? "nntp2 deleted it at Backblaze again." : mayBeLeft(key.name)),
      { cause: e },
    );
  }
}

/** Whether Backblaze takes the key in `kept`. A new one can take a moment. */
async function works(kept: Kept): Promise<boolean> {
  const found = await waitFor(async () => {
    try {
      // Each time anew: a sign-in that failed is remembered as failed.
      return await hostingAt(keyOfKept(kept)).id();
    } catch (e) {
      if (!(e instanceof ConnectError)) throw e;
      return undefined;
    }
  });
  return found !== undefined;
}

/** Deletes the key that the new one takes the place of. Gives what to tell the user when that fails. */
const endOlder = (account: HostingAccount, older: Kept): Promise<string | false> =>
  account.deleteKey(older.keyId, isNew(older)).then(
    () => false as const,
    () => `The older key could not be deleted. ${mayBeLeft(older.name)}`,
  );

/** What is set up on this computer, from the file alone. */
export const hostingShow = defineVerb<void, Hosting>({
  thing: "hosting",
  action: "show",
  changes: false,
  input(input) {
    onlyFields(input, "host");
    checkHost(input);
  },
  async run(paths) {
    const dir = hostingDirOf(paths);
    return viewOf(dir, await asking(readKept(dir)));
  },
});

/** Deletes the key of nntp2's at Backblaze, and then the file. What the guests have stays. */
export const hostingRemove = defineVerb<{ readonly confirm: boolean }, Hosting | HostingQuestion>({
  thing: "hosting",
  action: "remove",
  changes: true,
  publishes: "nothing",
  input(input) {
    onlyFields(input, "host", "confirm");
    checkHost(input);
    return { confirm: flagField(input, "confirm") };
  },
  run: (paths, { confirm }) => asking(remove(paths, confirm)),
});

async function remove(paths: Paths, confirm: boolean): Promise<Hosting | HostingQuestion> {
  const dir = hostingDirOf(paths);
  const none = () =>
    new NotFound("hosting at Backblaze is not set up on this computer. There is nothing to take away.");
  // Before the folder is made for the lock.
  if ((await readKept(dir)) === undefined) throw none();
  return changingKept(dir, async () => {
    const kept = await readKept(dir);
    if (kept === undefined) throw none();
    const ended = await endOwn(kept);
    if (ended === undefined && !confirm) {
      return {
        question:
          `The key ${kept.name} could not be deleted at Backblaze, so nothing was changed. Take the sign-in away on this ` +
          `computer alone? The key then goes on working. Delete it yourself, in Backblaze's pages under "Application Keys".`,
      };
    }
    await removeKept(dir);
    const first =
      ended === undefined
        ? `The sign-in is gone from this computer. ${mayBeLeft(kept.name)}`
        : ended === "deleted"
          ? "The sign-in is gone from this computer, and its key is deleted at Backblaze."
          : `The sign-in is gone from this computer. Backblaze did not take its key. If ${kept.name} still shows in Backblaze's pages under "Application Keys", delete it there.`;
    return viewOf(dir, undefined, [first, LEFT_AT_BACKBLAZE]);
  });
}

/** Has the kept key delete itself. Undefined when nobody knows that it is gone. */
async function endOwn(kept: Kept): Promise<"deleted" | "refused" | undefined> {
  const isRefused = () =>
    hostingAt(keyOfKept(kept))
      .id()
      .then(
        () => false,
        (e: unknown) => {
          // A new key can be refused before Backblaze takes it, so that says nothing of whether it is there.
          if (e instanceof ConnectError) return e instanceof KeyRefused && !isNew(kept);
          throw e;
        },
      );
  if (await isRefused()) return "refused";
  try {
    await hostingAt(keyOfKept(kept)).deleteKey(kept.keyId, isNew(kept));
    return "deleted";
  } catch (e) {
    if (!(e instanceof ConnectError)) throw e;
    // The answer can be lost after it was deleted.
    return (await isRefused()) ? "deleted" : undefined;
  }
}
