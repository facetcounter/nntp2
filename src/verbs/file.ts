/** The images that posts show. */
import { FILE_NAME } from "../image.ts";
import { type Bytes, PUBLIC_KEY } from "../keys.ts";
import { readFileOf } from "../tree.ts";
import { sentOf } from "../own/host.ts";
import { removeOwnFile } from "../own/items.ts";
import { publishState } from "../own/publish.ts";
import type { RemovedFile } from "../views.ts";
import { onlyFields, stringField } from "./input.ts";
import { defineVerb, identityOf, NotFound, readyUser, Refused, refuseUnpublished, refusing } from "./verb.ts";

/** The one verb whose result is not JSON: it gives the bytes of an image. */
export const fileGet = defineVerb<{ author: string; name: string }, Bytes>({
  thing: "file",
  action: "get",
  changes: false,
  input(given) {
    const author = stringField(given, "author") ?? "";
    const name = stringField(given, "name") ?? "";
    if (!PUBLIC_KEY.test(author) || !FILE_NAME.test(name)) {
      throw new NotFound("give the author's public key and the name of an image, as their post names it");
    }
    return { author, name };
  },
  async run(paths, { author, name }) {
    const { profile } = await readyUser(paths);
    const { meDir, connectionsDir } = paths;
    const bytes = await readFileOf(author, name, meDir, profile.publicKey, connectionsDir, profile.connections);
    if (bytes === undefined) {
      throw new NotFound(`no image ${name} by ${author}, or it fails its check, or you have no connection to them`);
    }
    return bytes;
  },
});

/** Removes an image that no item of the user's uses. One that is used goes with its item. */
export const fileRemove = defineVerb<{ name: string }, RemovedFile>({
  thing: "file",
  action: "remove",
  changes: true,
  publishes: "content",
  input(given) {
    onlyFields(given, "name");
    const name = stringField(given, "name") ?? "";
    if (!FILE_NAME.test(name)) throw new Refused("give the name of an image in your files/");
    return { name };
  },
  async run(paths, { name }) {
    const { publicKey } = await identityOf(paths);
    refuseUnpublished(paths, publicKey);
    if (!(await refusing(removeOwnFile(paths.meDir, publicKey, name)))) throw new Refused(`you have no image ${name}`);
    const sent = sentOf(paths.meDir, publicKey)!(`${publicKey}/files/${name}`);
    return { ...(await publishState(paths.meDir, paths.keyFile, paths.branch)), sent };
  },
});
