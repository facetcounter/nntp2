/** Posts. */
import { ImageError } from "../image.ts";
import { formatRef } from "../ref.ts";
import { type NewImage, writeOwnPost } from "../own/items.ts";
import type { Signed } from "../views.ts";
import { feedOf } from "./feed.ts";
import { field, flagField, stringField, textField, titleField } from "./input.ts";
import { chosenReaders, notesOf, readersOf, refuseLinks } from "./readers.ts";
import { defineVerb, publishedUser, Refused, refusing } from "./verb.ts";

/** The `images` of a post: a list of `{ data, alt }`, with the file's bytes in base64. */
export function imagesField(given: unknown): NewImage[] {
  const list = field(given, "images") ?? [];
  if (!Array.isArray(list)) throw new Refused('"images" must be a list');
  return list.map((image: unknown) => {
    const data = stringField(image, "data");
    if (data === undefined) throw new Refused('an image needs "data"');
    return { bytes: new Uint8Array(Buffer.from(data, "base64")), alt: stringField(image, "alt") ?? "" };
  });
}

/** The `to` of a private post: a list of connections, each by its name or its public key. */
function toField(given: unknown): string[] {
  const list = field(given, "to") ?? [];
  if (!Array.isArray(list) || list.some((who) => typeof who !== "string" || who.trim() === "")) {
    throw new Refused('"to" must be a list of names or public keys');
  }
  return list.map((who: string) => who.trim());
}

interface NewPost {
  readonly title?: string;
  readonly text: string;
  readonly images: readonly NewImage[];
  /** Who can read it, when it is private. Empty: only the user. */
  readonly to?: readonly string[];
}

/** With `private` or anyone in `to`, the post is private. */
export const postCreate = defineVerb<NewPost, Signed>({
  thing: "post",
  action: "create",
  changes: true,
  publishes: "content",
  input(given) {
    const title = titleField(given) || undefined;
    const images = imagesField(given);
    const to = toField(given);
    const isPrivate = flagField(given, "private") || to.length > 0;
    if (isPrivate && images.length > 0) throw new Refused("a private post cannot have images yet");
    return {
      ...(title === undefined ? {} : { title }),
      text: textField(given, images.length > 0),
      images,
      ...(isPrivate ? { to } : {}),
    };
  },
  async run(paths, { to, ...post }) {
    const user = await publishedUser(paths);
    await refuseLinks(paths, user, post.text, to !== undefined);
    const who = to === undefined ? undefined : await chosenReaders(paths, user, to);
    const readers = who === undefined ? {} : readersOf(who);
    const key = await refusing(writeOwnPost(paths.meDir, user.identity, { ...post, ...readers }), ImageError);
    return { key: formatRef(key), feed: await feedOf(paths), ...(who === undefined ? {} : notesOf(who)) };
  },
});
