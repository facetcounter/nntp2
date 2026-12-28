/**
 * The diagrams on the "Interactive diagrams" page: each common use of the
 * cryptography as steps between an author and a reader or an audience. The
 * facts are in "Signed files", "Private items", "Encryption keys" and
 * "Verifying" in docs/format.md, and in the keys-and-encryption skill. Change
 * this file when they change. No React and no DOM.
 *
 * In a text, `[term]` or `[words|term]` marks a term of the glossary,
 * `` `code` `` is code, and `~words~` carry the supernova of `site/Nova.tsx`, and `*words*` the black hole of `site/Doom.tsx`.
 */

/** A word a visitor may not know, and what it means in one or two sentences. */
export const GLOSSARY = {
  "private key":
    "32 random bytes in one file on your machine. It makes signatures, and the key that opens private posts is worked out from it. It is never published.",
  "public key":
    "64 characters, worked out from the private key. It checks signatures, it is safe to give to anyone, and it is who you are.",
  "key pair":
    "Two numbers made together. What the private one signs, the public one can check, and the public one does not give the private one away.",
  signature:
    "128 characters that only the holder of a private key can make, for one exact run of bytes. Anyone with the public key can check it.",
  Ed25519: "The kind of key pair and signature that nntp2 uses for identity. It is built into Node and the browser.",
  "signed bytes": "Every byte of a file after its first line. The first line is the signature itself.",
  "connection line": "A line of text with someone's public key in it. You get it from the person, once.",
  profile:
    "A signed file in each person's repository. It holds their handle, their connections and their encryption key.",
  hash: "A short fingerprint of some bytes. The same bytes always give the same one, and nobody can work back from it to the bytes.",
  "SHA-256": "The hash that nntp2 uses. Its fingerprint is 32 bytes.",
  "encryption key":
    "The public half of a second key pair, used only for private posts. A person publishes it in their signed profile, and others seal to it. It is 1,216 bytes.",
  "decryption key":
    "The private half of that second key pair. It is worked out from the private key whenever it is needed, and it stays on its owner's machine.",
  "MLKEM768-X25519":
    "Two ways for two people to arrive at one secret, ML-KEM-768 and X25519, used together. It holds as long as either one does.",
  encapsulation:
    "Making a new shared secret for one encryption key. It gives 1,120 bytes, which only the holder of the matching decryption key can turn back into the same secret. Turning them back is decapsulation.",
  "shared secret":
    "Bytes that the author and one reader both arrive at, and nobody else does: the author by encapsulation, the reader by decapsulation. It is not written anywhere.",
  "HKDF-SHA-256":
    "A way to work out one key from another, with a label that says what the new key is for. The same input always gives the same key.",
  "AES-256-GCM":
    "The cipher that encrypts with a 32-byte key. The same key decrypts, and it refuses when a byte of what it encrypted was changed.",
  "content key":
    "32 random bytes, new for each version of a private post. Whoever has it can open the post, so it is what each slot holds.",
  "post key": "The key that encrypts the post itself. It is worked out from the content key and the salt.",
  salt: "32 random bytes, new each time anything is sealed, so that no key is used twice. It is not secret.",
  nonce:
    "A number a cipher needs, which must never repeat under one key. nntp2 uses zeros, and that is safe only because each key encrypts one thing.",
  slot: "1,168 bytes that give the content key to one reader. A private post has one for each reader and one for its author, and none says whose it is.",
  "slot key": "The key that encrypts the content key in one slot. It is worked out from the shared secret.",
  commit:
    "The SHA-256 of a fixed label and the content key, in the first 32 bytes of a private post. A reader checks it, so every reader opens the same words.",
  padding:
    "Zeros added to a private post before it is encrypted, up to the next power of two and to 1,024 bytes at least. An onlooker then learns its size only roughly.",
  acknowledgement:
    "A signed file of your own that names one version of someone's post and holds the hash of its exact bytes. It says that you read that version.",
  confirmation: "The author's signed answer to an acknowledgement. It holds a whole copy of the acknowledgement.",
  group:
    "The author of a message and everyone it is to. Two messages are in the same group when those people are the same.",
  motion: "A signed file that asks a question, lists the options, and names who may vote.",
  "ballot text":
    "What a motion asks, its options, its voters and its rules, written in one way only, so that everyone who votes signs the same thing.",
  proof:
    "A voter's signature of the hash of the ballot text and their choice. Anyone can check it without any file from the voter.",
  result: "One voter's signature under the whole count: the ballot text, and the proof of each vote that counts.",
  "item key":
    "The name of one version of a post: its author's public key, its id and its version. It is part of what the post key and each slot key are worked out from.",
} as const;

export type Term = keyof typeof GLOSSARY;

/** A piece of a text, as `parse` gives it. */
export type Part =
  | { readonly kind: "text" | "code" | "nova" | "doom"; readonly text: string }
  | { readonly kind: "term"; readonly text: string; readonly term: string };

/** A text of this file as its pieces. A term that the glossary lacks is still a `term`: the test finds it. */
export function parse(text: string): Part[] {
  return text
    .split(/(\[[^\]]+\]|`[^`]+`|~[^~]+~|\*[^*]+\*)/)
    .filter((piece) => piece !== "")
    .map((piece): Part => {
      const inner = piece.slice(1, -1);
      if (piece.startsWith("`")) return { kind: "code", text: inner };
      if (piece.startsWith("~")) return { kind: "nova", text: inner };
      if (piece.startsWith("*")) return { kind: "doom", text: inner };
      if (!piece.startsWith("[")) return { kind: "text", text: piece };
      const [words, term] = inner.split("|");
      return { kind: "term", text: words!, term: term ?? words! };
    });
}

/** `secret` and `public` are the two halves of a key pair. `made` is a key that is worked out or random. */
export type Kind = "secret" | "public" | "made" | "data";

/** Everything a step can use or make. A label is a text, as `parse` reads it. */
export const ELEMENTS = {
  "brian-secret": { kind: "secret", label: "Brian's [private key]" },
  "brian-public": { kind: "public", label: "Brian's [public key]" },
  "brian-encrypt": { kind: "public", label: "Brian's [encryption key]" },
  "phil-encrypt": { kind: "public", label: "Phil's [encryption key]" },
  "phil-secret": { kind: "secret", label: "Phil's [private key]" },
  "phil-public": { kind: "public", label: "Phil's [public key]" },
  "phil-decrypt": { kind: "secret", label: "Phil's [decryption key]" },
  "readers-secret": { kind: "secret", label: "Each reader's [private key]" },
  "readers-public": { kind: "public", label: "Each reader's [public key]" },
  "readers-encrypt": { kind: "public", label: "Each reader's [encryption key]" },
  line: { kind: "data", label: "Brian's [connection line]" },
  unsigned: { kind: "data", label: "The file, not signed yet" },
  signature: { kind: "data", label: "The [signature]" },
  file: { kind: "data", label: "The signed file" },
  copy: { kind: "data", label: "Phil's copy of the file" },
  verdict: { kind: "data", label: "The result of the check" },
  inner: { kind: "data", label: "The inner post" },
  "content-key": { kind: "made", label: "The [content key]" },
  salt: { kind: "data", label: "The [salt]" },
  sealed: { kind: "data", label: "The sealed post" },
  commit: { kind: "data", label: "The [commit]" },
  slots: { kind: "data", label: "The [slots|slot]" },
  "phil-content-key": { kind: "made", label: "A [content key] of Phil's" },
  "ack-hash": { kind: "data", label: "The [hash] of the file Phil read" },
  ack: { kind: "data", label: "Phil's signed [acknowledgement]" },
  confirmation: { kind: "data", label: "Brian's signed [confirmation]" },
  "motion-unsigned": { kind: "data", label: "The [motion], not signed yet" },
  motion: { kind: "data", label: "The signed [motion]" },
  "ballot-hash": { kind: "data", label: "The hash of the [ballot text]" },
  proof: { kind: "data", label: "Phil's [proof]" },
  votes: { kind: "data", label: "The signed votes" },
  count: { kind: "data", label: "Brian's own count" },
  result: { kind: "data", label: "Brian's signed [result]" },
  "phil-line": { kind: "data", label: "Phil's [connection line]" },
  "reply-unsigned": { kind: "data", label: "Phil's reply, not signed yet" },
  reply: { kind: "data", label: "Phil's signed reply" },
  "reply-inner": { kind: "data", label: "The inner reply" },
  "private-reply": { kind: "data", label: "Phil's signed private reply" },
  "private-file": { kind: "data", label: "The signed private post" },
  "private-copy": { kind: "data", label: "Phil's copy of the private post" },
} as const satisfies Record<string, { kind: Kind; label: string }>;

export type ElementId = keyof typeof ELEMENTS;

export type Party = "author" | "reader";

/** Something the centre draws: its name, and its size when that is a fact of the format. */
export interface Piece {
  readonly kind: Kind;
  readonly name: string;
  readonly size?: string;
}

/** A row of a small diagram: boxes side by side, or the operation that leads from one row to the next. */
export type Row = { readonly boxes: readonly Piece[] } | { readonly op: string };

export interface Modal {
  readonly title: string;
  /** Each is drawn on its own, from top to bottom. */
  readonly diagrams: readonly (readonly Row[])[];
  /** A numbered list, for the one that is a list of checks. */
  readonly list?: readonly string[];
  readonly text: readonly string[];
}

export const MODALS = {
  "signed-bytes": {
    title: "What a signature covers",
    diagrams: [
      [
        {
          boxes: [
            { kind: "data", name: "The [signed bytes]: every byte after the first line" },
            { kind: "secret", name: "Brian's [private key]" },
          ],
        },
        { op: "[Ed25519] signs" },
        { boxes: [{ kind: "data", name: "The [signature]", size: "64 bytes, written as 128 characters" }] },
        { op: "written as the first line" },
        { boxes: [{ kind: "data", name: "The file: `sig: <signature>`, then the signed bytes as they were" }] },
      ],
    ],
    text: [
      "The signature covers the exact bytes of the file: the headers, the blank line and the words. A reader checks those same bytes, as they arrived.",
      "Nobody reads a file and then signs or checks a copy that they built again. Two programs can build the same content into different bytes, and then a good file would fail.",
    ],
  },
  checks: {
    title: "What a reader checks",
    diagrams: [],
    list: [
      "The first line is a valid [signature] of the [signed bytes], under the [public key] in the `author` header. This comes before anything else in the file is used.",
      "The file has the layout of a signed file, with each required header there once.",
      "`nntp2` is a version of the format that the reader knows.",
      "The file is stored at `<author>/<id>/<version>.txt`, so it cannot be passed off under another key's name.",
      "`created` is a well-formed time, and every `ref` is well formed.",
    ],
    text: [
      "A file that fails any of these is treated as missing. The reader shows no part of it, not even with a warning.",
      "The key itself is the one that the reader's connection recorded, from the person.",
    ],
  },
  "two-keys": {
    title: "One private key, two key pairs",
    diagrams: [
      [
        { boxes: [{ kind: "secret", name: "The [private key]", size: "32 random bytes, in one file" }] },
        { op: "used as it is, to sign" },
        { boxes: [{ kind: "public", name: "The signing [key pair], [Ed25519]. Its public half is who you are." }] },
      ],
      [
        { boxes: [{ kind: "secret", name: "The same [private key]" }] },
        { op: "[HKDF-SHA-256], with the label `nntp2 encrypt 1`" },
        {
          boxes: [
            { kind: "secret", name: "The [decryption key], which stays on your machine" },
            { kind: "public", name: "The [encryption key], in your signed [profile]", size: "1,216 bytes" },
          ],
        },
      ],
    ],
    text: [
      "Both come from one private key, so there is still one file to back up. The encryption pair is [MLKEM768-X25519].",
      "They are separate because of what happens when something goes wrong. An encryption key has to be replaceable, and a public key cannot change. A leaked encryption key exposes private posts, and does not let anyone sign as you. The app cannot replace an encryption key yet.",
      "It has a cost: ~a leaked private key gives away every key derived from it.~",
    ],
  },
  seal: {
    title: "Sealing the post",
    diagrams: [
      [
        {
          boxes: [
            { kind: "made", name: "The [content key]", size: "32 random bytes, new for this version" },
            { kind: "data", name: "The [salt]", size: "32 random bytes, new each time" },
          ],
        },
        { op: "[HKDF-SHA-256], with the salt and the [item key]" },
        { boxes: [{ kind: "made", name: "The [post key]", size: "32 bytes" }] },
        { op: "[AES-256-GCM] encrypts the inner post, with its [padding]" },
        { boxes: [{ kind: "data", name: "The sealed post" }] },
      ],
      [
        { boxes: [{ kind: "made", name: "The same [content key]" }] },
        { op: "[SHA-256], after the label `nntp2 private commit 1`" },
        { boxes: [{ kind: "data", name: "The [commit]", size: "32 bytes" }] },
      ],
    ],
    text: [
      "Each key encrypts one thing. The [nonce] is zeros, which is safe only then. So a new salt is made whenever anything is sealed, and an edit gets a new content key.",
      "A reader checks the commit against the content key from their own slot. Without it, an author could make one post that shows different words to different readers.",
      "The encryption also takes in every byte of the body before the sealed post: the commit, the count of slots, the slots and the salt.",
    ],
  },
  slot: {
    title: "One slot",
    diagrams: [
      [
        { boxes: [{ kind: "public", name: "The reader's [encryption key], from their signed [profile]" }] },
        { op: "[encapsulation]" },
        {
          boxes: [
            { kind: "data", name: "What goes in the slot", size: "1,120 bytes" },
            { kind: "made", name: "A [shared secret], which is not written anywhere" },
          ],
        },
        {
          op: "[HKDF-SHA-256] of the shared secret, with the [item key], the 1,120 bytes and the reader's encryption key",
        },
        { boxes: [{ kind: "made", name: "The [slot key]", size: "32 bytes" }] },
        { op: "[AES-256-GCM] encrypts the [content key]" },
        { boxes: [{ kind: "data", name: "The content key, encrypted", size: "48 bytes" }] },
        { op: "the 1,120 bytes and the 48 bytes together" },
        { boxes: [{ kind: "data", name: "One [slot], with no name on it", size: "1,168 bytes" }] },
      ],
    ],
    text: [
      "There is one slot for each reader and one for the author, who could not otherwise read their own post. They are written in random order.",
      "Anyone can count the slots. Nobody can tell from a slot whose it is.",
    ],
  },
  "open-slot": {
    title: "Trying a slot",
    diagrams: [
      [
        {
          boxes: [
            { kind: "data", name: "The first part of a [slot]", size: "1,120 bytes" },
            { kind: "secret", name: "Phil's [decryption key]" },
          ],
        },
        { op: "[decapsulation|encapsulation]" },
        { boxes: [{ kind: "made", name: "A [shared secret]" }] },
        { op: "[HKDF-SHA-256], as the author did" },
        { boxes: [{ kind: "made", name: "A [slot key]" }] },
        { op: "[AES-256-GCM] tries the last 48 bytes of the slot" },
        {
          boxes: [
            { kind: "made", name: "From his own slot: the [content key]" },
            { kind: "data", name: "From someone else's: nothing, and that is no error" },
          ],
        },
      ],
    ],
    text: [
      "A slot does not say whose it is, so the reader tries every one.",
      "A post with no slot for him is left out of what he sees. It is not a gap, so no placeholder shows.",
    ],
  },
  ballot: {
    title: "The ballot and the proof",
    diagrams: [
      [
        { boxes: [{ kind: "data", name: "The [motion]: its question, options, voters, closing time and rules" }] },
        { op: "written in one way only" },
        { boxes: [{ kind: "data", name: "The [ballot text]" }] },
        { op: "[SHA-256]" },
        { boxes: [{ kind: "data", name: "The ballot hash", size: "64 characters" }] },
      ],
      [
        {
          boxes: [
            { kind: "data", name: "`nntp2 vote 1`, the ballot hash, and the choice" },
            { kind: "secret", name: "The voter's [private key]" },
          ],
        },
        { op: "[Ed25519] signs" },
        { boxes: [{ kind: "data", name: "The [proof]", size: "128 characters" }] },
      ],
    ],
    text: [
      "The ballot text holds nothing that changes when the motion is sealed again, so the hash stays the same.",
      "A signed file starts `nntp2: `, so no [signature] of a file can pass for a proof.",
      "Anyone with the ballot text can check a proof. So a `seen` line shows what someone voted even after they removed their vote, and nobody can write one for a vote that was never made.",
    ],
  },
} as const satisfies Record<string, Modal>;

export type ModalId = keyof typeof MODALS;

/** How a check came out, or the post it lets through, drawn in the centre. The switch changes both. */
export type Live = "verdict" | "post";

export interface Step {
  readonly who: Party;
  /**
   * What the one who acts thinks they are doing when this step is theirs to press, in their own words, such as
   * "I'm pressing Publish." It stays until a later step of theirs has another, because most steps are done for
   * them without their knowing. These are a person's words and not the page's: they may say "publish".
   */
  readonly thought?: string;
  /** What they think once the step is done, such as "I published it. Now I wait." */
  readonly then?: string;
  /** The words on the button. */
  readonly button: string;
  /** The operation in a few words, for the middle of the picture. */
  readonly op: string;
  /** What shows beside the button. Each was held at the start or made by an earlier step. */
  readonly uses: readonly ElementId[];
  /** What the step makes at random, shown beside the button as new. */
  readonly fresh?: readonly ElementId[];
  /** What exists once the step is done, with `fresh`. */
  readonly makes: readonly ElementId[];
  /** The operation, for the centre. */
  readonly did: string;
  /** What `did` says when a letter of the reader's copy was changed. */
  readonly changed?: string;
  readonly shows?: readonly Piece[];
  readonly live?: Live;
  /** What one side has from the other once the step is done. How it gets there is not this page's subject. */
  readonly crosses?: {
    readonly what: string;
    readonly to: Party;
    /** The keys that the other side holds from then on. */
    readonly carries?: readonly ElementId[];
  };
  /** Offers the switch that changes a letter of the reader's copy, from this step on. */
  readonly tamper?: true;
  readonly limit?: string;
  readonly modal?: ModalId;
}

export interface Scenario {
  /** The page's address ends in `#<id>` to open this one. */
  readonly id: string;
  readonly label: string;
  readonly intro: string;
  /** The heading of the right column, and who is in it. The author is always Brian. */
  readonly right: "Reader" | "Audience";
  readonly people: readonly string[];
  /** What each side has before the first step. */
  readonly holds: Readonly<Record<Party, readonly ElementId[]>>;
  readonly steps: readonly Step[];
  /** What the scenario does not give, under the diagram. */
  readonly limits: readonly string[];
}

const PRIVATE_LIMITS: readonly string[] = [
  "It does not hide that Brian wrote something private, when, its size to the nearest power of two, or how many keys can open it.",
  "It does not expire. The encrypted file stays public for good, and a reader can copy what they read.",
  "It does not protect a leaked private key. ~One leaked private key opens every private post its owner could ever read.~",
  "Nobody who knows cryptography has reviewed it yet. A fault found later cannot be fixed in a file that is already public.",
];

/** Steps that more than one scenario has. A scenario adds what its user is thinking. */
const SIGN: Step = {
  who: "author",
  button: "Sign it",
  op: "[Ed25519] signs",
  uses: ["brian-secret", "unsigned"],
  makes: ["signature", "file", "copy"],
  did: "[Ed25519] signs the [signed bytes] with Brian's [private key]. The [signature] becomes the first line of the file.",
  crosses: { what: "The signed file", to: "reader" },
  limit: "A signed file verifies in every copy, whoever holds it. Once someone else has it, it cannot be taken back.",
  modal: "signed-bytes",
};
const CHECK_ONLY: Step = {
  who: "reader",
  button: "Check the signature",
  op: "[Ed25519] checks",
  uses: ["brian-public", "copy"],
  makes: ["verdict"],
  did: "[Ed25519] checks the [signature] against every one of the [signed bytes], with Brian's [public key]. That takes the file and the key and nothing else. Nobody is asked.",
  live: "verdict",
  modal: "checks",
};
/** The same, with the switch that changes a letter of the copy. */
const CHECK: Step = { ...CHECK_ONLY, tamper: true };
const SEAL: Step = {
  who: "author",
  button: "Seal it",
  op: "[AES-256-GCM] encrypts",
  uses: ["inner"],
  fresh: ["content-key", "salt"],
  makes: ["sealed", "commit"],
  did: "[HKDF-SHA-256] of the [content key], with the [salt], gives the [post key]. [AES-256-GCM] encrypts the inner file with it. The [commit] is a [hash] of the content key, made with [SHA-256].",
  shows: [
    { kind: "made", name: "The content key", size: "32 random bytes" },
    { kind: "data", name: "The salt", size: "32 random bytes" },
    { kind: "data", name: "The commit", size: "32 bytes" },
    { kind: "data", name: "The sealed text" },
  ],
  modal: "seal",
};
const SLOTS: Step = {
  who: "author",
  button: "Make a slot for each reader",
  op: "[encapsulation], once for each",
  uses: ["content-key", "readers-encrypt", "brian-encrypt"],
  makes: ["slots"],
  did: "For each reader, [encapsulation] to their [encryption key] gives a [shared secret]. [HKDF-SHA-256] of it gives a [slot key], and that encrypts the content key. Brian gets a slot too. The slots go in random order, and none says whose it is.",
  shows: [
    { kind: "data", name: "A [slot]", size: "1,168 bytes" },
    { kind: "data", name: "A [slot]", size: "1,168 bytes" },
    { kind: "data", name: "A [slot]", size: "1,168 bytes" },
  ],
  modal: "slot",
};
const SIGN_PRIVATE: Step = {
  who: "author",
  button: "Sign it",
  op: "[Ed25519] signs",
  uses: ["brian-secret", "commit", "slots", "salt", "sealed"],
  makes: ["private-file", "private-copy"],
  did: "The outer file has `type: application/x-nntp2-private`, and no title. Its body is the commit, the count of slots, the slots, the salt and the sealed text. [Ed25519] signs it with Brian's [private key], as it signs any file.",
  shows: [{ kind: "data", name: "`sig`, `author`, `id`, `version`, `created`, `type`, and a body of bytes" }],
  crosses: { what: "The signed private file", to: "reader" },
  limit:
    "Anyone who has the file can see that Brian wrote something private, when, its size to the nearest power of two, and that three keys can open it. Not whose they are.",
};
const CHECK_PRIVATE: Step = {
  who: "reader",
  button: "Check the signature",
  op: "[Ed25519] checks",
  uses: ["brian-public", "private-copy"],
  makes: [],
  did: "As for any file: [Ed25519] checks the [signature] with Brian's [public key], before anything else in the file is used. Anyone can do this much, reader or not.",
};
const DECRYPT_KEY: Step = {
  who: "reader",
  button: "Get your decryption key",
  op: "[HKDF-SHA-256] derives",
  uses: ["phil-secret"],
  makes: ["phil-decrypt"],
  did: "[HKDF-SHA-256] makes Phil's [decryption key] again from his [private key]. It stays on his machine, and the app's page in the browser never has it.",
};
const TRY_SLOTS: Step = {
  who: "reader",
  button: "Try every slot",
  op: "[decapsulation|encapsulation], for each slot",
  uses: ["phil-decrypt", "private-copy"],
  makes: ["content-key"],
  did: "For each [slot], [decapsulation|encapsulation] gives a [shared secret], and from it a [slot key]. One slot opens and gives the [content key]. The others give a key that decrypts nothing, which is no error.",
  shows: [
    { kind: "data", name: "A slot: opens nothing" },
    { kind: "made", name: "A slot: the content key", size: "32 bytes" },
    { kind: "data", name: "A slot: opens nothing" },
  ],
  modal: "open-slot",
};
const CHECK_COMMIT: Step = {
  who: "reader",
  button: "Check the commit",
  op: "[SHA-256] compares",
  uses: ["content-key", "private-copy"],
  makes: [],
  did: "The [SHA-256] of the content key has to be the [commit] at the start of the body. Otherwise an author could make one file that shows different words to different readers, and the file is treated as missing.",
};
const OPEN: Step = {
  who: "reader",
  button: "Open it",
  op: "[AES-256-GCM] decrypts",
  uses: ["content-key", "private-copy"],
  makes: ["inner"],
  did: "[HKDF-SHA-256] of the content key, with the [salt] from the file, gives the [post key]. [AES-256-GCM] decrypts the sealed text, and the [padding] comes off.",
  shows: [{ kind: "data", name: "The inner file: its type, its words and its `to` headers" }],
};

export const SCENARIOS: readonly Scenario[] = [
  {
    id: "identity",
    label: "Identity",
    intro:
      "Brian and Phil each make an identity, and then connect. These are the only times that keys change hands. Every other scenario starts from here, with the identities made and the connections added.",
    right: "Reader",
    people: ["philLapsley"],
    holds: { author: [], reader: [] },
    steps: [
      {
        who: "author",
        thought: "I'm pressing “Create a new identity”.",
        then: "I have an identity. There was no password to choose.",
        button: "Create an identity",
        op: "makes a [key pair]",
        uses: [],
        fresh: ["brian-secret"],
        makes: ["brian-public"],
        did: "Brian's own machine makes 32 random bytes. That is his [private key], and it goes in one file that never leaves the machine. His [public key] is worked out from it, and the private key cannot be worked out from the public one. From now on the public key is who Brian is.",
        shows: [
          { kind: "secret", name: "The private key", size: "32 random bytes, in one file" },
          { kind: "public", name: "The public key", size: "64 characters, safe to give to anyone" },
        ],
        limit:
          "Nobody issued this identity, so nobody can take it back, and nobody can reset it. *A lost key file is a lost identity.* ~Someone who copies the key file can sign as Brian for good.~",
      },
      {
        who: "author",
        button: "Sign your profile",
        op: "[HKDF-SHA-256] derives, [Ed25519] signs",
        uses: ["brian-secret"],
        makes: ["brian-encrypt"],
        did: "The app makes a second [key pair] from the same private key, for private posts only. Its public half, the [encryption key], goes in Brian's [profile], and the profile is signed with his private key. That [signature] is what ties the encryption key to him. Brian does nothing for this, and does not see it.",
        shows: [
          { kind: "public", name: "`encrypt: 1 <key>` in the profile", size: "1,216 bytes" },
          { kind: "data", name: "The signed profile" },
        ],
        modal: "two-keys",
      },
      {
        who: "reader",
        thought: "I'm pressing “Create a new identity”.",
        then: "I have an identity.",
        button: "Create an identity",
        op: "makes a [key pair]",
        uses: [],
        fresh: ["phil-secret"],
        makes: ["phil-public"],
        did: "Phil's machine does the same, with random bytes of its own. Neither of them asked anyone, and neither knows the other's key yet.",
        shows: [
          { kind: "secret", name: "The private key", size: "32 random bytes, in one file" },
          { kind: "public", name: "The public key", size: "64 characters, safe to give to anyone" },
        ],
      },
      {
        who: "reader",
        button: "Sign your profile",
        op: "[HKDF-SHA-256] derives, [Ed25519] signs",
        uses: ["phil-secret"],
        makes: ["phil-encrypt"],
        did: "Phil's app does the same: an [encryption key] from his own private key, in his own signed [profile].",
        shows: [
          { kind: "public", name: "`encrypt: 1 <key>` in the profile", size: "1,216 bytes" },
          { kind: "data", name: "The signed profile" },
        ],
      },
      {
        who: "author",
        thought: "I'm sending Phil my connection line.",
        then: "I sent it. Now I wait for Phil.",
        button: "Give your connection line",
        op: "hands it over, in person",
        uses: ["brian-public"],
        makes: ["line"],
        did: "Brian gives Phil his [connection line] himself, once. It holds his [public key]. This is the one key that has to come from the person.",
        crosses: { what: "Brian's public key, in his connection line", to: "reader", carries: ["brian-public"] },
      },
      {
        who: "reader",
        thought: "I'm adding Brian as a connection.",
        then: "I follow Brian now.",
        button: "Add the connection",
        op: "records the key, and [Ed25519] checks",
        uses: ["line", "phil-secret"],
        makes: [],
        did: "Phil's [profile] records Brian's public key, and Phil signs the profile again. Then Phil's app checks Brian's profile with that key, and takes Brian's [encryption key] from it. From now on, everything Phil reads as Brian's is checked against the key from the line.",
        crosses: { what: "Brian's encryption key, in his signed profile", to: "reader", carries: ["brian-encrypt"] },
      },
      {
        who: "reader",
        thought: "I'm sending Brian my line too.",
        then: "I sent it.",
        button: "Give your connection line",
        op: "hands it over, in person",
        uses: ["phil-public"],
        makes: ["phil-line"],
        did: "A connection goes one way, so Phil gives Brian his own [connection line], with his [public key] in it.",
        crosses: { what: "Phil's public key, in his connection line", to: "author", carries: ["phil-public"] },
      },
      {
        who: "author",
        thought: "I'm adding Phil as a connection.",
        then: "Phil and I follow each other.",
        button: "Add the connection",
        op: "records the key, and [Ed25519] checks",
        uses: ["phil-line", "brian-secret"],
        makes: [],
        did: "Brian's [profile] records Phil's public key, and Brian signs it again. His app checks Phil's profile with that key, and takes Phil's [encryption key] from it. Each now holds two keys of the other's, and no private key went anywhere.",
        crosses: { what: "Phil's encryption key, in his signed profile", to: "author", carries: ["phil-encrypt"] },
      },
    ],
    limits: [
      "It does not show who is behind a key. Each settles that once, by getting the line from the other person.",
      "It does not give anyone a name. A handle is what a person calls themselves, and it proves nothing.",
      "It does not hide whom you follow. A connection is a line in your profile, and the profile is public.",
      "It cannot be done again. A public key cannot change, so the identity is this key for good.",
    ],
  },
  {
    id: "post",
    label: "A signed post",
    intro:
      "Brian writes a post, and Phil reads it and replies. Every post, reply and reaction is a file signed and checked in this way.",
    right: "Reader",
    people: ["philLapsley"],
    holds: {
      author: ["brian-secret", "brian-public", "phil-public"],
      reader: ["phil-secret", "phil-public", "brian-public"],
    },
    steps: [
      {
        who: "author",
        thought: "I'm writing a post.",
        button: "Write the post",
        op: "writes the file",
        uses: ["brian-public"],
        makes: ["unsigned"],
        did: "The app writes the file: its headers, a blank line and the words. The `author` header is Brian's [public key], so that a reader knows which key to check with.",
      },
      { ...SIGN, thought: "I'm pressing Publish.", then: "I published it. Now I wait." },
      { ...CHECK, thought: "I'm opening my feed." },
      {
        who: "reader",
        button: "Show it",
        op: "shows the post",
        uses: ["verdict"],
        makes: [],
        did: "The post shows under the name that Phil's connection gives. It is byte for byte what the holder of Brian's key signed.",
        thought: "I'm reading Brian's post.",
        changed: "Nothing shows. A file that fails the check is treated as missing: no part of it, and no warning.",
        live: "post",
      },
      {
        who: "reader",
        thought: "I'm writing a reply.",
        button: "Write a reply",
        op: "writes a file of his own",
        uses: ["phil-public", "copy"],
        makes: ["reply-unsigned"],
        did: "A reply is an ordinary file with one more header, `ref`, which names what it answers: Brian's [public key], the id of his post and its version. Its `author` is Phil. It is Phil's file, among Phil's own, and nothing of Brian's is changed.",
        shows: [{ kind: "data", name: "`author: <Phil's key>` and `ref: <Brian's key>/<id>/1`, then the words" }],
      },
      {
        who: "reader",
        thought: "I'm pressing Publish.",
        then: "I replied. Now I wait.",
        button: "Sign the reply",
        op: "[Ed25519] signs",
        uses: ["phil-secret", "reply-unsigned"],
        makes: ["reply"],
        did: "[Ed25519] signs the reply with Phil's [private key], as it signs any file. Brian's key has no part in it, and Brian does not have to agree to it.",
        crosses: { what: "Phil's signed reply", to: "author" },
      },
      {
        who: "author",
        thought: "I'm opening my feed.",
        then: "I'm reading Phil's reply.",
        button: "Check the reply, and show it",
        op: "[Ed25519] checks",
        uses: ["phil-public", "reply", "file"],
        makes: [],
        did: "Brian's app checks Phil's [signature] with Phil's public key, from the connection. The `ref` names Brian's post, so the reply shows under it, and it says which version it answers.",
      },
    ],
    limits: [
      "It does not show the time. The `created` header is Brian's own claim, and nothing checks it.",
      "It does not hide anything. The file is public.",
      "It cannot be taken back. Every copy of the file that someone holds still verifies as Brian's.",
      "It gives Brian no say over the reply. The reply is Phil's file, and it stays when Brian's post goes.",
    ],
  },
  {
    id: "private",
    label: "A private post",
    intro:
      "Brian writes a post that only Phil and facetcounter-test can open. Phil opens it and replies, to the same readers. Anyone may hold the files.",
    right: "Audience",
    people: ["philLapsley", "facetcounter-test"],
    holds: {
      author: ["brian-secret", "brian-public", "brian-encrypt", "readers-public", "readers-encrypt"],
      reader: ["phil-secret", "phil-public", "brian-public", "readers-encrypt"],
    },
    steps: [
      {
        who: "author",
        thought: "I'm choosing who can read this.",
        button: "Choose who can read",
        op: "chooses the readers",
        uses: ["readers-public"],
        makes: [],
        did: "Brian ticks Phil and facetcounter-test, who are connections of his. He is always a reader himself, or he could not read his own post.",
      },
      {
        who: "author",
        thought: "I'm writing a private post.",
        button: "Write the inner post",
        op: "writes, and pads",
        uses: ["readers-public"],
        makes: ["inner"],
        did: "The inner file holds everything that is hidden: its type, its title, its words, and a `to` header with the public key of each reader but Brian. [Padding|padding] brings it up to the next power of two.",
        shows: [{ kind: "data", name: "The inner file, padded", size: "1,024 bytes at least" }],
      },
      { ...SEAL, thought: "I'm pressing Publish." },
      SLOTS,
      { ...SIGN_PRIVATE, then: "I published it. Now I wait." },
      { ...CHECK_PRIVATE, thought: "I'm opening my feed." },
      DECRYPT_KEY,
      TRY_SLOTS,
      CHECK_COMMIT,
      OPEN,
      {
        who: "reader",
        button: "Show it",
        op: "shows the post",
        uses: ["inner"],
        makes: [],
        thought: "I'm reading Brian's private post.",
        did: "The post shows, with whom Brian says it is for. That list is his word: a slot has no name on it. The opened words are kept in memory, and are never written to a file.",
      },
      {
        who: "reader",
        thought: "I'm writing a reply.",
        button: "Write a reply",
        op: "writes, and pads",
        uses: ["inner"],
        makes: ["reply-inner"],
        did: "A reply to a private post is private, to the same readers. Its `ref`, which names Brian's post, is inside with its words, where only they can see it. Outside, it would show what the reply answers.",
        shows: [
          {
            kind: "data",
            name: "The inner reply: its `ref`, its `to` headers and its words",
            size: "1,024 bytes at least",
          },
        ],
      },
      {
        who: "reader",
        thought: "I'm pressing Publish.",
        then: "I replied. Now I wait.",
        button: "Seal and sign the reply",
        op: "seals, and [Ed25519] signs",
        uses: ["phil-secret", "readers-encrypt", "reply-inner"],
        fresh: ["phil-content-key"],
        makes: ["private-reply"],
        did: "Phil's app seals the reply as Brian's sealed the post: a new [content key], a [slot] for each of the same readers and one for Phil, and then Phil's own [signature].",
        crosses: { what: "Phil's signed private reply", to: "author" },
        modal: "seal",
      },
      {
        who: "author",
        thought: "I'm opening my feed.",
        then: "I'm reading Phil's reply.",
        button: "Open the reply, and show it",
        op: "[Ed25519] checks, [AES-256-GCM] decrypts",
        uses: ["readers-public", "brian-secret", "private-reply"],
        makes: [],
        did: "Brian's app checks Phil's signature with Phil's [public key]. Then it does what Phil's did: it finds its own slot with Brian's [decryption key], checks the [commit], and opens the reply. The `ref` inside names Brian's post, so the reply shows under it.",
      },
    ],
    limits: PRIVATE_LIMITS,
  },
  {
    id: "ack",
    label: "Acknowledge a post",
    intro: "Brian writes a post, Phil reads it and says that he did, and Brian signs that back.",
    right: "Reader",
    people: ["philLapsley"],
    holds: {
      author: ["brian-secret", "brian-public", "phil-public"],
      reader: ["phil-secret", "phil-public", "brian-public"],
    },
    steps: [
      {
        who: "author",
        thought: "I'm writing a post.",
        button: "Write the post",
        op: "writes the file",
        uses: ["brian-public"],
        makes: ["unsigned"],
        did: "The app writes the file: its headers, a blank line and the words.",
      },
      { ...SIGN, thought: "I'm pressing Publish.", then: "I published it. Now I wait." },
      { ...CHECK_ONLY, thought: "I'm opening my feed.", then: "I'm reading Brian's post." },
      {
        who: "reader",
        thought: "I'm pressing Acknowledge.",
        button: "Hash the post",
        op: "[SHA-256] hashes",
        uses: ["copy"],
        makes: ["ack-hash"],
        did: "The body of an [acknowledgement] is the [SHA-256] of the exact bytes of the file that Phil read. It names one version of the post, so it says which words he read.",
        shows: [{ kind: "data", name: "The [hash] of Brian's file", size: "64 characters" }],
      },
      {
        who: "reader",
        then: "I acknowledged it.",
        button: "Sign the acknowledgement",
        op: "[Ed25519] signs",
        uses: ["phil-secret", "ack-hash"],
        makes: ["ack"],
        did: "The acknowledgement is a file of Phil's own, signed with his [private key] like any other. It tells Brian, and everyone who follows Phil, that he read that version.",
        crosses: { what: "Phil's signed acknowledgement", to: "author" },
      },
      {
        who: "author",
        thought: "I'm looking at who read my post.",
        then: "I see that Phil read it.",
        button: "Check the acknowledgement",
        op: "[Ed25519] checks, [SHA-256] compares",
        uses: ["phil-public", "ack", "file"],
        makes: [],
        did: "[Ed25519] checks Phil's [signature] with Phil's [public key]. Then the hash in it is held against the SHA-256 of Brian's own file. If they differ, the app says that it was another text of this version that was acknowledged.",
      },
      {
        who: "author",
        thought: "I'm pressing Confirm.",
        then: "I confirmed it.",
        button: "Sign a confirmation",
        op: "[Ed25519] signs",
        uses: ["brian-secret", "ack"],
        makes: ["confirmation"],
        did: "A [confirmation] is Brian's own file. Its body is the hash, an empty line, and the exact bytes of Phil's acknowledgement. It holds that copy, so it stands even when the acknowledgement is no longer among Phil's files.",
        shows: [{ kind: "data", name: "The hash, then Phil's whole signed acknowledgement" }],
        crosses: { what: "Brian's signed confirmation", to: "reader" },
      },
    ],
    limits: [
      "It does not follow an edit. An acknowledgement of an earlier version stays, and the app says that it is of an earlier version.",
      "It cannot be taken back for certain. Phil can remove his acknowledgement, but copies may remain, and a confirmation holds one.",
      "It does not hide anything, unless the post is private. Then the acknowledgement and the confirmation are private too, to the same readers.",
    ],
  },
  {
    id: "chat",
    label: "Chat",
    intro:
      "Brian sends a message to a group, and Phil answers. Each message is a private file, sealed to everyone in the group.",
    right: "Audience",
    people: ["philLapsley", "facetcounter-test"],
    holds: {
      author: ["brian-secret", "brian-public", "brian-encrypt", "readers-public", "readers-encrypt"],
      reader: ["phil-secret", "phil-public", "brian-public", "readers-encrypt"],
    },
    steps: [
      {
        who: "author",
        thought: "I'm typing a message to the group.",
        button: "Write the message",
        op: "writes, and pads",
        uses: ["readers-public"],
        makes: ["inner"],
        did: "The inner file has the type of a message, a `to` header for each other person, and a `member` header for everyone in the [group]. The group is its people, and nothing else: it has no owner and no id, and its first message is what starts it.",
        shows: [{ kind: "data", name: "The inner file, padded", size: "1,024 bytes at least" }],
      },
      { ...SEAL, thought: "I'm pressing Send." },
      SLOTS,
      { ...SIGN_PRIVATE, then: "I sent it. Now I wait.", crosses: { what: "The signed message", to: "reader" } },
      { ...CHECK_PRIVATE, thought: "I'm opening the chat." },
      DECRYPT_KEY,
      TRY_SLOTS,
      CHECK_COMMIT,
      OPEN,
      {
        who: "reader",
        then: "I'm reading Brian's message.",
        button: "Show it in the group",
        op: "checks who is in the group",
        uses: ["inner"],
        makes: [],
        did: "The app checks that there is a `member` for Brian and for each `to`, and for nobody else, and that Phil is one of them. Then the message shows with the others of that group, in the order of their `created` times.",
      },
      {
        who: "reader",
        thought: "I'm typing an answer, and pressing Send.",
        then: "I sent my answer.",
        button: "Write back",
        op: "seals, and [Ed25519] signs",
        uses: ["phil-secret", "readers-encrypt"],
        fresh: ["phil-content-key"],
        makes: [],
        did: "Phil's answer is a new message of his own: a new [content key], a slot for everyone in the group, and his own [signature]. Nothing in it names Brian's message. It is in the same group because it is to the same people.",
        crosses: { what: "Phil's signed message", to: "author" },
      },
    ],
    limits: [
      ...PRIVATE_LIMITS,
      "It does not know the time. Messages are in the order of their `created` headers, and each is its author's own claim.",
    ],
  },
  {
    id: "vote",
    label: "Vote",
    intro:
      "Brian asks a question, Phil and facetcounter-test vote with him, and they sign the count. Each piece is a signed file of its author's own.",
    right: "Audience",
    people: ["philLapsley", "facetcounter-test"],
    holds: {
      author: ["brian-secret", "brian-public", "readers-public"],
      reader: ["phil-secret", "phil-public", "brian-public"],
    },
    steps: [
      {
        who: "author",
        thought: "I'm writing a question for the group.",
        button: "Write the motion",
        op: "writes the file",
        uses: ["readers-public"],
        makes: ["motion-unsigned"],
        did: "The [motion] holds the question, the options, a `voter` header with the [public key] of each person who may vote, when voting closes, how many must vote, and the share an option needs to pass.",
        shows: [{ kind: "data", name: "`title`, `option`, `voter`, `closes`, `quorum` and `pass`" }],
      },
      {
        who: "author",
        button: "Sign it",
        op: "[Ed25519] signs",
        thought: "I'm pressing Publish.",
        then: "I asked. Now I wait for the votes.",
        uses: ["brian-secret", "motion-unsigned"],
        makes: ["motion"],
        did: "[Ed25519] signs it with Brian's [private key]. A motion cannot be edited afterwards, or a vote could end up under other words.",
        crosses: { what: "The signed motion", to: "reader" },
      },
      {
        who: "reader",
        thought: "I'm reading Brian's question.",
        button: "Check the motion",
        op: "[Ed25519] checks",
        uses: ["brian-public", "motion"],
        makes: [],
        did: "[Ed25519] checks the [signature] with Brian's public key, as for any file. The app also checks that Phil is one of the voters.",
      },
      {
        who: "reader",
        thought: "I'm choosing tea, and pressing Vote.",
        button: "Work out the ballot hash",
        op: "[SHA-256] hashes",
        uses: ["motion"],
        makes: ["ballot-hash"],
        did: "What people vote on is the [ballot text]: the motion's question, options, voters and rules, written in one way only. Its [SHA-256] is the ballot hash, and everyone works out the same one.",
        shows: [{ kind: "data", name: "The ballot hash", size: "64 characters" }],
        modal: "ballot",
      },
      {
        who: "reader",
        button: "Sign your choice",
        op: "[Ed25519] signs",
        uses: ["phil-secret", "ballot-hash"],
        makes: ["proof"],
        did: "A [proof] is Phil's [signature] of three lines: `nntp2 vote 1`, the ballot hash, and his choice. Anyone with the ballot text can check it, with no file from Phil.",
        shows: [{ kind: "data", name: "The proof", size: "128 characters" }],
      },
      {
        who: "reader",
        then: "I voted. That is for good.",
        button: "Sign the vote",
        op: "[Ed25519] signs",
        uses: ["phil-secret", "proof"],
        makes: ["votes"],
        did: "The vote is a file of Phil's own, with his choice, his proof, and a `seen` line for every other vote he had when he voted. He signs it like any file. A vote is once and for good.",
        shows: [{ kind: "data", name: "`choice`, `proof`, and a `seen` for each vote he has" }],
        crosses: { what: "Each voter's signed vote", to: "author" },
      },
      {
        who: "author",
        thought: "I'm looking at how the vote went.",
        button: "Count",
        op: "checks each [proof], and counts",
        uses: ["readers-public", "votes"],
        makes: ["count"],
        did: "Everyone counts for themselves, and the count is stored nowhere. A vote counts when its proof is right and it is in time. Someone with right proofs of two choices voted twice, and none of their votes count. An option wins with enough votes and a large enough share.",
      },
      {
        who: "author",
        thought: "I'm pressing Sign the result.",
        then: "I signed the result.",
        button: "Sign the result",
        op: "[Ed25519] signs",
        uses: ["brian-secret", "count"],
        makes: ["result"],
        did: "A [result] is one voter's [signature] under the whole count. Its body is the ballot text, and it has a `vote` line with the proof of each vote that counts.",
        shows: [{ kind: "data", name: "The ballot text, and a `vote` for each voter" }],
        crosses: { what: "Brian's signed result", to: "reader" },
      },
      {
        who: "reader",
        thought: "I'm signing the result too.",
        then: "I signed it. The result is final.",
        button: "Sign the same result",
        op: "counts, and [Ed25519] signs",
        uses: ["phil-secret", "result", "votes"],
        makes: [],
        did: "Phil counts for himself and signs a result of his own. The result is final when more than half of the voters have signed the same one. From then on the votes in it count, and no others.",
        crosses: { what: "Phil's signed result", to: "author" },
      },
    ],
    limits: [
      "It does not know the time. Anyone can put an earlier time on a vote, and the others may sign it in good faith. Signing the result ends that.",
      "It does not stop more than half of the voters from signing a result that leaves a vote out. Everyone who has that vote sees that it is missing.",
      "It cannot be changed. A vote stays as it was made, and a second choice by the same voter cancels both.",
    ],
  },
];

/** The scenario with this id, if there is one. */
export function scenarioOf(id: string): Scenario | undefined {
  return SCENARIOS.find((s) => s.id === id);
}

/** What exists in a scenario before the step at `index`: what both sides held, and what the earlier steps made. */
export function madeBefore(scenario: Scenario, index: number): Set<ElementId> {
  const made = new Set<ElementId>([...scenario.holds.author, ...scenario.holds.reader]);
  for (const step of scenario.steps.slice(0, index)) {
    for (const id of [...(step.fresh ?? []), ...step.makes]) made.add(id);
  }
  return made;
}

/** Whether a step uses a key at all. A step that only moves a file does not. */
export function usesKey(step: Step): boolean {
  return [...step.uses, ...(step.fresh ?? [])].some((id) => ELEMENTS[id].kind !== "data");
}

/** Every text a visitor can read in a scenario, to check the terms and the wording. */
export function textsOf(scenario: Scenario): string[] {
  const pieces = (shows: readonly Piece[] | undefined) => (shows ?? []).flatMap((p) => [p.name, p.size ?? ""]);
  return [
    scenario.intro,
    ...scenario.limits,
    ...scenario.steps.flatMap((step) => [
      step.button,
      step.op,
      step.did,
      step.changed ?? "",
      step.limit ?? "",
      step.crosses?.what ?? "",
      ...pieces(step.shows),
      ...[...step.uses, ...(step.fresh ?? [])].map((id) => ELEMENTS[id].label),
    ]),
  ];
}

/** Every text in a modal. */
export function modalTexts(modal: Modal): string[] {
  return [
    modal.title,
    ...modal.text,
    ...(modal.list ?? []),
    ...modal.diagrams
      .flat()
      .flatMap((row) => ("op" in row ? [row.op] : row.boxes.flatMap((b) => [b.name, b.size ?? ""]))),
  ];
}

/** The keys each side holds once `done` steps are done: its own, those it made, and those handed to it. */
export function keysHeld(scenario: Scenario, done: number): Record<Party, ElementId[]> {
  const held: Record<Party, Set<ElementId>> = {
    author: new Set(scenario.holds.author),
    reader: new Set(scenario.holds.reader),
  };
  for (const step of scenario.steps.slice(0, done)) {
    for (const id of [...(step.fresh ?? []), ...step.makes]) held[step.who].add(id);
    for (const id of step.crosses?.carries ?? []) held[step.crosses!.to].add(id);
  }
  const keys = (ids: Set<ElementId>) => [...ids].filter((id) => ELEMENTS[id].kind !== "data");
  return { author: keys(held.author), reader: keys(held.reader) };
}

/** What each side thinks it is doing when `done` steps are done and the next one waits to be pressed. */
export function thoughts(scenario: Scenario, done: number): Partial<Record<Party, string>> {
  const thinks: Partial<Record<Party, string>> = {};
  scenario.steps.slice(0, done + 1).forEach((step, index) => {
    if (step.thought !== undefined) thinks[step.who] = step.thought;
    if (index < done && step.then !== undefined) thinks[step.who] = step.then;
  });
  return thinks;
}
