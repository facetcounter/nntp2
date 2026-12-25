/** Offers: a thing to give away or to lend, help, or something to teach. See "Offers" in docs/format.md. */
import { offerHasTag } from "../feed.ts";
import { ImageError } from "../image.ts";
import { isOffer, isOfferWord, OFFER_KINDS, offerTitleProblem } from "../offers.ts";
import { editOwnOffer, type NewImage, type OfferChange, writeOwnPost } from "../own/items.ts";
import { formatRef } from "../ref.ts";
import { encryptionOf } from "../seal.ts";
import { isTag } from "../tags.ts";
import { readVersions } from "../tree.ts";
import type { Offers, Signed } from "../views.ts";
import { feedOf } from "./feed.ts";
import { field, onlyFields, type OwnRef, ownRefField, stringField, textField, titleField } from "./input.ts";
import { imagesField } from "./post.ts";
import { refuseLinks } from "./readers.ts";
import { defineVerb, NotFound, publishedUser, Refused, refusing } from "./verb.ts";

/**
 * A time that someone gave, as it is written in a header: in UTC, to the
 * second. It has to be later than now, and to say its zone: this computer's
 * is not always that of the user.
 */
function laterTime(text: string, name: string): string {
  const at = /^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(text) ? Date.parse(text) : NaN;
  if (Number.isNaN(at)) throw new Refused(`"${name}" must be a time such as 2027-01-03T23:59:59Z`);
  if (!(at > Date.now())) throw new Refused(`"${name}" has to be later than now`);
  return new Date(at).toISOString().replace(/\.\d+Z$/, "Z");
}

interface NewOffer {
  readonly kind: string;
  readonly title: string;
  readonly text: string;
  readonly images: readonly NewImage[];
  readonly until?: string;
}

/** Signs an offer of one of the four kinds. The text may be empty: the title says what is offered. */
export const offerCreate = defineVerb<NewOffer, Signed>({
  thing: "offer",
  action: "create",
  changes: true,
  publishes: "content",
  input(given) {
    onlyFields(given, "kind", "title", "text", "images", "until");
    const kind = OFFER_KINDS.find((known) => known === stringField(given, "kind"));
    if (kind === undefined) throw new Refused(`the kind of an offer is one of ${OFFER_KINDS.join(", ")}`);
    const title = titleField(given) ?? "";
    const problem = offerTitleProblem(title);
    if (problem !== undefined) throw new Refused(problem);
    const until = stringField(given, "until");
    return {
      kind,
      title,
      text: textField(given, true),
      images: imagesField(given),
      ...(until === undefined ? {} : { until: laterTime(until, "until") }),
    };
  },
  async run(paths, { kind, until, ...post }) {
    const user = await publishedUser(paths);
    await refuseLinks(paths, user, post.text, false);
    const offer = { kind, ...(until === undefined ? {} : { until }) };
    const key = await refusing(writeOwnPost(paths.meDir, user.identity, { ...post, offer }), ImageError);
    return { key: formatRef(key), feed: await feedOf(paths) };
  },
});

/** The `available` of an edit: true or false, and as text in a command. */
function availableField(given: unknown): boolean | undefined {
  const value = field(given, "available");
  if (value === undefined || typeof value === "boolean") return value;
  if (value === "yes" || value === "no") return value === "yes";
  throw new Refused('"available" must be yes or no');
}

/**
 * Signs the next version of an offer of the user's own with its state
 * changed: whether it is available, and its last moment, which `null` or
 * `none` takes off. The rest stays as it was.
 */
export const offerEdit = defineVerb<{ ref: OwnRef } & OfferChange, Signed>({
  thing: "offer",
  action: "edit",
  changes: true,
  publishes: "content",
  input(given) {
    onlyFields(given, "ref", "available", "until");
    const available = availableField(given);
    const asked = field(given, "until");
    const until = asked === null || asked === "none" ? null : stringField(given, "until");
    if (available === undefined && until === undefined) {
      throw new Refused("say what to change: whether it is available, or its last day");
    }
    return {
      ref: ownRefField(given),
      ...(available === undefined ? {} : { available }),
      ...(until === undefined ? {} : { until: until === null ? null : laterTime(until, "until") }),
    };
  },
  async run(paths, { ref, ...change }) {
    const { identity } = await publishedUser(paths);
    if (ref.author !== undefined && ref.author !== identity.publicKey) {
      throw new Refused(`that is ${ref.author}'s offer. You can change only your own.`);
    }
    const own = { author: identity.publicKey, id: ref.id };
    const latest = (await readVersions(paths.meDir, own, await encryptionOf(identity))).at(-1);
    if (latest === undefined) throw new NotFound(`you have no content ${ref.id}`);
    if (!isOffer(latest)) throw new Refused("that is not an offer");
    const key = await refusing(editOwnOffer(paths.meDir, identity, ref.id, change));
    return { key: formatRef(key), feed: await feedOf(paths) };
  },
});

/** A field that is true or false, also as text, which is what a query string has. Absent is false. */
function yesField(given: unknown, name: string): boolean {
  const value = field(given, name) ?? false;
  if (value === true || value === "true") return true;
  if (value === false || value === "false") return false;
  throw new Refused(`"${name}" must be true or false`);
}

/**
 * The offers of the user and their connections, the latest first. With
 * `kind` only those of one kind, with `tag` only those under it, and with
 * `ended` also those whose last day has passed.
 */
export const offerList = defineVerb<{ kind?: string; tag?: string; ended: boolean }, Offers>({
  thing: "offer",
  action: "list",
  changes: false,
  input(given) {
    onlyFields(given, "kind", "tag", "ended");
    const kind = stringField(given, "kind");
    if (kind !== undefined && !isOfferWord(kind)) {
      throw new Refused(`a kind is one word, such as ${OFFER_KINDS.join(", ")}`);
    }
    const tag = stringField(given, "tag");
    if (tag !== undefined && !isTag(tag)) {
      throw new Refused("a tag is 1 to 64 lowercase letters, digits and hyphens, without its #");
    }
    return {
      ...(kind === undefined ? {} : { kind }),
      ...(tag === undefined ? {} : { tag }),
      ended: yesField(given, "ended"),
    };
  },
  async run(paths, { kind, tag, ended }) {
    const { offers } = await feedOf(paths);
    return {
      offers: offers.filter(
        (offer) =>
          (kind === undefined || offer.kind === kind) &&
          (tag === undefined || offerHasTag(offer, tag)) &&
          (ended || offer.state !== "ended"),
      ),
    };
  },
});
