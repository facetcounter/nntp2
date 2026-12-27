/** The images that posts show. */
import { isFileName, SEALED_NAME } from "../image.ts";
import type { ItemKey } from "../item.ts";
import { type Bytes, PUBLIC_KEY } from "../keys.ts";
import { parseRef } from "../ref.ts";
import { encryptionOf } from "../seal.ts";
import { readFileOf, readSealedFileOf } from "../tree.ts";
import { sentOf } from "../own/host.ts";
import { removeOwnFile } from "../own/items.ts";
import { publishState } from "../own/publish.ts";
import type { RemovedFile } from "../views.ts";
import { onlyFields, stringField } from "./input.ts";
import { defineVerb, identityOf, NotFound, readyUser, Refused, refuseUnpublished, refusing } from "./verb.ts";

interface WantedFile {
  readonly author: string;
  readonly name: string;
  /** The version of an item by `author` that names the file. Set for a sealed file, and only for that. */
  readonly item?: ItemKey;
}

/**
 * The one verb whose result is not JSON: it gives the bytes of an image. A
 * sealed file is opened with the key in the private item that names it, so
 * `item` says which that is, as `<contentid>/<version>`. The key stays here.
 */
export const fileGet = defineVerb<WantedFile, Bytes>({
  thing: "file",
  action: "get",
  changes: false,
  input(given) {
    const author = stringField(given, "author") ?? "";
    const name = stringField(given, "name") ?? "";
    if (!PUBLIC_KEY.test(author) || !isFileName(name)) {
      throw new NotFound("give the author's public key and the name of an image, as their post names it");
    }
    const named = stringField(given, "item");
    if (!SEALED_NAME.test(name)) {
      if (named !== undefined) throw new Refused('"item" is only for the image of a private post');
      return { author, name };
    }
    const item = parseRef(`${author}/${named ?? ""}`);
    if (item?.version === undefined) {
      throw new NotFound('an image of a private post needs "item", the post that names it, as <contentid>/<version>');
    }
    return { author, name, item: { author, id: item.id, version: item.version } };
  },
  async run(paths, { author, name, item }) {
    const { profile, identity } = await readyUser(paths);
    const { meDir, connectionsDir } = paths;
    const where = [meDir, profile.publicKey, connectionsDir, profile.connections] as const;
    if (item !== undefined) {
      const image = await readSealedFileOf(item, name, ...where, await encryptionOf(identity));
      if (image !== undefined) return image;
      // The same whatever is wrong, so that it says nothing about an item that does not open.
      throw new NotFound(
        `no post by ${author} that you can open shows that image, or it is missing or fails its check`,
      );
    }
    const bytes = await readFileOf(author, name, ...where);
    if (bytes === undefined) {
      throw new NotFound(`no image ${name} by ${author}, or it fails its check, or you have no connection to them`);
    }
    return bytes;
  },
});

/** Removes an image or a sealed file that no item of the user's uses. One that is used goes with its item. */
export const fileRemove = defineVerb<{ name: string }, RemovedFile>({
  thing: "file",
  action: "remove",
  changes: true,
  publishes: "content",
  input(given) {
    onlyFields(given, "name");
    const name = stringField(given, "name") ?? "";
    if (!isFileName(name)) throw new Refused("give the name of an image in your files/");
    return { name };
  },
  async run(paths, { name }) {
    const identity = await identityOf(paths);
    const { publicKey } = identity;
    refuseUnpublished(paths, publicKey);
    if (!(await refusing(removeOwnFile(paths.meDir, identity, name)))) {
      throw new Refused(`you have no ${SEALED_NAME.test(name) ? "file" : "image"} ${name}`);
    }
    const sent = sentOf(paths.meDir, publicKey)!(`${publicKey}/files/${name}`);
    return { ...(await publishState(paths.meDir, paths.keyFile, paths.branch)), sent };
  },
});
