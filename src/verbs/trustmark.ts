/** Trust marks: saying that you believe what one version of an item says. */
import { canBeMarked } from "../item.ts";
import { isSealed } from "../private.ts";
import { formatRef, type Ref } from "../ref.ts";
import { encryptionOf } from "../seal.ts";
import { sentOf } from "../own/host.ts";
import { markTrustworthy, unmarkTrustworthy } from "../own/items.ts";
import { readContent } from "../tree.ts";
import type { Marked, Unmarked } from "../views.ts";
import { feedOf } from "./feed.ts";
import { refField } from "./input.ts";
import { notesOf, sameReaders } from "./readers.ts";
import { defineVerb, NotFound, publishedUser, Refused } from "./verb.ts";

interface Trustmark {
  readonly ref: Ref;
}

const input = (given: unknown): Trustmark => ({ ref: refField(given) });

/**
 * Marks the version `ref` names, or the latest that the user has, as
 * trustworthy. It replaces a mark of theirs on another text of that content. A
 * mark on something private is private, to the same people.
 */
export const trustmarkCreate = defineVerb<Trustmark, Marked>({
  thing: "trustmark",
  action: "create",
  changes: true,
  publishes: "content",
  input,
  async run(paths, { ref }) {
    const user = await publishedUser(paths);
    const { identity, profile } = user;
    const me = identity.publicKey;
    if (ref.author === me) throw new Refused("you cannot mark your own item as trustworthy");
    const encryption = await encryptionOf(identity);
    const versions = await readContent(ref, paths.meDir, me, paths.connectionsDir, profile.connections, encryption);
    if (versions.length === 0) {
      throw new NotFound("you do not have that in a connection's copy. Pull, then try again.");
    }
    const opened = versions.filter((item) => !isSealed(item));
    if (opened.length === 0) throw new Refused("that is private, and your key does not open it");
    if (!opened.every(canBeMarked)) throw new Refused("only a post or a reply can be marked as trustworthy");
    const item =
      ref.version === undefined ? opened.at(-1) : opened.find(({ key: { version } }) => version === ref.version);
    if (item === undefined) throw new NotFound(`you do not have version ${ref.version} of that`);
    const who = await sameReaders(paths, user, item.key);
    const key = await markTrustworthy(paths.meDir, identity, item, who.readers);
    const feed = await feedOf(paths);
    return key === undefined ? { feed } : { key: formatRef(key), feed, ...notesOf(who) };
  },
});

/** Takes back the user's mark on the content `ref` names, whichever version either of them names. */
export const trustmarkRemove = defineVerb<Trustmark, Unmarked>({
  thing: "trustmark",
  action: "remove",
  changes: true,
  publishes: "content",
  input,
  async run(paths, { ref }) {
    const { identity } = await publishedUser(paths);
    const removed = await unmarkTrustworthy(paths.meDir, identity, ref);
    const sent = sentOf(paths.meDir, identity.publicKey)!;
    const each = new Set(removed.map((id) => sent(`${identity.publicKey}/${id}/`)));
    return {
      ...(await feedOf(paths)),
      removed: removed.length,
      sent: each.has("yes") ? "yes" : each.has("maybe") ? "maybe" : "no",
    };
  },
});
