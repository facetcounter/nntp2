/** Photos: one square picture with a caption, for the feed of pictures. */
import { ImageError } from "../image.ts";
import { writeOwnPhoto } from "../own/items.ts";
import { captionProblem } from "../photos.ts";
import { formatRef } from "../ref.ts";
import type { Signed } from "../views.ts";
import { feedOf } from "./feed.ts";
import { field, onlyFields, stringField } from "./input.ts";
import { defineVerb, publishedUser, Refused, refusing } from "./verb.ts";

interface NewPhoto {
  /** The picture, as the user's file has it. It is not cut or changed here. */
  readonly bytes: Uint8Array<ArrayBuffer>;
  readonly alt: string;
  readonly caption: string;
}

/**
 * Signs a photo. The picture has to be square and no larger than a photo may
 * be already: the app cuts it before it sends it, and a command takes one
 * that is ready.
 */
export const photoCreate = defineVerb<NewPhoto, Signed>({
  thing: "photo",
  action: "create",
  changes: true,
  publishes: "content",
  input(given) {
    onlyFields(given, "image", "caption");
    const image = field(given, "image");
    const data = stringField(image, "data");
    if (data === undefined) throw new Refused('a photo needs an "image" with its "data"');
    const caption = stringField(given, "caption") ?? "";
    const problem = captionProblem(caption);
    if (problem !== undefined) throw new Refused(problem);
    return { bytes: new Uint8Array(Buffer.from(data, "base64")), alt: stringField(image, "alt") ?? "", caption };
  },
  async run(paths, { bytes, alt, caption }) {
    const user = await publishedUser(paths);
    const key = await refusing(
      writeOwnPhoto(paths.meDir, user.identity, { image: { bytes, alt }, caption }),
      ImageError,
    );
    return { key: formatRef(key), feed: await feedOf(paths) };
  },
});
