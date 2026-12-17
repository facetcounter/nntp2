/** Acknowledgements: telling an author that you read one version of their item, and confirming that. */
import { isAcknowledgement } from "../acknowledgement.ts";
import { isMessage } from "../message.ts";
import { isSealed } from "../private.ts";
import { formatRef, type Ref } from "../ref.ts";
import { encryptionOf } from "../seal.ts";
import { sentOf } from "../own/host.ts";
import { acknowledge, ownAcknowledgements, unacknowledge } from "../own/items.ts";
import { readContentFiles } from "../tree.ts";
import type { Acknowledged, Unacknowledged } from "../views.ts";
import { feedOf, readLibrary } from "./feed.ts";
import { refField } from "./input.ts";
import { notesOf, sameReaders } from "./readers.ts";
import { defineVerb, NotFound, publishedUser, Refused } from "./verb.ts";

interface Acknowledgement {
  readonly ref: Ref;
}

const input = (given: unknown): Acknowledgement => ({ ref: refField(given) });

/**
 * Acknowledges the version `ref` names, or the latest that the user has, as
 * its file is on disk. Given an acknowledgement of the user's own item, confirms
 * it. One of something private is private, to the same people.
 */
export const acknowledgementCreate = defineVerb<Acknowledgement, Acknowledged>({
  thing: "acknowledgement",
  action: "create",
  changes: true,
  publishes: "content",
  input,
  async run(paths, { ref }) {
    const user = await publishedUser(paths);
    const { identity, profile } = user;
    const me = identity.publicKey;
    const files = await readContentFiles(
      ref,
      paths.meDir,
      me,
      paths.connectionsDir,
      profile.connections,
      await encryptionOf(identity),
    );
    if (files.length === 0) {
      throw new NotFound("you do not have that in your tree or a connection's copy. Pull, then try again.");
    }
    if (files.some(({ item }) => isMessage(item))) throw new Refused("a message cannot be acknowledged");
    const opened = files.filter(({ item }) => !isSealed(item));
    const chosen =
      ref.version === undefined ? opened.at(-1) : opened.find(({ item }) => item.key.version === ref.version);
    if (chosen === undefined) {
      if (opened.length === 0) throw new Refused("that is private, and your key does not open it");
      throw new NotFound(`you do not have version ${ref.version} of that`);
    }
    const { item, raw } = chosen;
    if (isAcknowledgement(item)) {
      if (item.acknowledgement?.confirms !== undefined)
        throw new Refused("that is a confirmation, and nobody confirms one");
      if (item.refs[0]!.author !== me) throw new Refused("you can confirm only an acknowledgement of your own item");
    } else if (item.key.author === me) {
      throw new Refused("you cannot acknowledge your own item");
    }
    const who = await sameReaders(paths, user, item.key);
    const key = await acknowledge(paths.meDir, identity, item, raw, who.readers);
    const feed = await feedOf(paths);
    return key === undefined ? { feed } : { key: formatRef(key), feed, ...notesOf(who) };
  },
});

/**
 * Takes back the user's acknowledgements and confirmations of the content `ref`
 * names: of its version, or of every version without one. Says when one of them
 * was confirmed, because the confirmation holds a copy.
 */
export const acknowledgementRemove = defineVerb<Acknowledgement, Unacknowledged>({
  thing: "acknowledgement",
  action: "remove",
  changes: true,
  publishes: "content",
  input,
  async run(paths, { ref }) {
    const { identity } = await publishedUser(paths);
    const mine = new Set((await ownAcknowledgements(paths.meDir, identity, ref)).map((item) => formatRef(item.key)));
    const { items } = await readLibrary(paths);
    const confirmed = items.some((item) => {
      const confirms = item.acknowledgement?.confirms;
      return confirms !== undefined && mine.has(formatRef(confirms.key));
    });
    const removed = await unacknowledge(paths.meDir, identity, ref);
    const sent = sentOf(paths.meDir, identity.publicKey)!;
    const each = new Set(removed.map((id) => sent(`${identity.publicKey}/${id}/`)));
    return {
      ...(await feedOf(paths)),
      removed: removed.length,
      sent: each.has("yes") ? "yes" : each.has("maybe") ? "maybe" : "no",
      ...(confirmed && removed.length > 0 ? { confirmed: true } : {}),
    };
  },
});
