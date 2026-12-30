/**
 * The breakdown on the cryptography page: for each thing a user does, which
 * key is used, whose it is, what follows and what does not. The facts are in
 * the README, docs/format.md, the keys-and-encryption skill and the
 * private-posts plan. Change this file when they change.
 */

export interface KeyUse {
  /** Which half of a key pair, or `none` when the action uses no key. */
  readonly key: "secret" | "public" | "none";
  readonly whose: string;
  readonly does: string;
}

export interface Context {
  /** The page's address ends in `#<id>` to open this one. */
  readonly id: string;
  /** What the user is doing, as a few words for a button. */
  readonly label: string;
  /** The plan that will build it, by file name. Absent when it is built. */
  readonly plan?: string;
  /** What the user sees or presses in the app. */
  readonly sees: string;
  readonly keys: readonly KeyUse[];
  /** What follows from it. */
  readonly gives: readonly string[];
  /** What it does not give. */
  /** `*Words*` and `~words~` carry the signs of `site/Signs.tsx`. */
  readonly not: readonly string[];
}

export const CONTEXTS: readonly Context[] = [
  {
    id: "identity",
    label: "Create an identity",
    sees: "You press “Create a new identity”. The app shows you a public key. There is no password to choose and no address to confirm.",
    keys: [
      {
        key: "secret",
        whose: "Your private key",
        does: "It is made here: 32 random bytes, written to one file on your machine, identity.key. It stays in that file. The app's own page in the browser never sees it.",
      },
      {
        key: "public",
        whose: "Your public key",
        does: "It is worked out from the private key, and the private key cannot be worked out from it. It is 64 characters, it is safe to give to anyone, and from now on it is who you are.",
      },
    ],
    gives: [
      "Nobody issued your identity, so nobody can suspend it or take it back.",
      "The same key file on another computer is the same you.",
    ],
    not: [
      "A reset. Nobody else holds a copy of the private key, so *a lost key file is a lost identity.* Keep a copy somewhere safe.",
      "A replacement. Your public key cannot change and cannot be withdrawn, so ~someone who copies your key file can sign as you for good.~",
      "A name. Your handle is what you call yourself. It proves nothing, and two people can choose the same one.",
    ],
  },
  {
    id: "signing",
    label: "Post, reply or react",
    sees: "You press “Post”. The post shows in your feed under your name, and a bar says there is one change that is not published.",
    keys: [
      {
        key: "secret",
        whose: "Your private key",
        does: "It signs the exact bytes of the file: its headers and its text. The signature is the file's first line.",
      },
      {
        key: "public",
        whose: "Your public key",
        does: "It is written in the file's author header, so that a reader knows which key to check the signature with.",
      },
    ],
    gives: [
      "Proof that the holder of your private key wrote exactly these bytes.",
      "A reply, a reaction, an acknowledgement, a trust mark or a vote is the same kind of file. It is in your own repository, it is signed by you, and it names what it is about.",
    ],
    not: [
      "The time. The created header is your own claim, and nothing checks it.",
      "Secrecy. A post is public unless you make it private, and a private post uses a different key too.",
    ],
  },
  {
    id: "reading",
    label: "Read someone's post",
    sees: "A post shows under a name. A post that was changed after it was signed does not show at all.",
    keys: [
      {
        key: "public",
        whose: "The author's public key",
        does: "Your reader checks the signature with it, against every byte of the file. That takes the file and the key and nothing else. No server is asked.",
      },
      {
        key: "none",
        whose: "Your own keys",
        does: "They are not used. Reading signs nothing, so it needs no private key.",
      },
    ],
    gives: [
      "The post is byte for byte what the holder of that key signed. The host that served it could not have changed it.",
      "A file that fails the check is treated as missing. The reader shows no part of it, not even with a warning.",
    ],
    not: [
      "Who is behind the key. You settle that once, when you add the connection.",
      "That this is what the author said yesterday. An author can sign a new version, and can even sign different text under the same version number.",
    ],
  },
  {
    id: "connecting",
    label: "Add a connection",
    sees: "Someone gives you a line that starts with “connection:”. You paste it, and the app shows their public key in full for you to check against the one they gave you.",
    keys: [
      {
        key: "public",
        whose: "Their public key",
        does: "It is recorded in your profile, once. From then on the app holds their location to that key, and warns you if the location ever shows another.",
      },
      {
        key: "secret",
        whose: "Your private key",
        does: "It signs your profile again, with the new connection in it.",
      },
    ],
    gives: [
      "Everything you later read from them is checked against the key you added, and not against whatever their location says that day.",
      "Names you can rely on. The reader shows your own alias for a connection, or the handle your connection recorded. A stranger who takes someone's handle is in nobody's connections, so the reader has no name to show for them.",
    ],
    not: [
      "Proof that the key belongs to the person you think. Only you can settle that, by getting the line from them directly.",
      "Privacy. A connection is a line in your public profile, so anyone can see whom you pull from, and how well you know them if you say so.",
      "A connection back. They are not told, and they see nothing of yours until they add you.",
    ],
  },
  {
    id: "publishing",
    label: "Publish",
    sees: "Each thing you do is published as you do it, and the app says so before you start. If you choose to press “Publish” instead, the app lists each file, says that publishing is permanent, and asks before it does anything.",
    keys: [
      {
        key: "none",
        whose: "Your private key",
        does: "It is not used. Every file was signed when you wrote it. The app checks that git ignores the key file, and refuses to publish if it does not.",
      },
      {
        key: "public",
        whose: "Your public key",
        does: "It names the one directory your repository holds. Every file in it has to verify against that key, or the app refuses to publish.",
      },
    ],
    gives: [
      "A host that is trusted for nothing. It stores files and serves them. It cannot forge a file, and it cannot change one without the signature failing.",
    ],
    not: [
      "A way to take it back. A signed file stays valid in every copy, whoever holds it. Anything you publish can be kept and shown by other people for good.",
      "A promise that the host keeps serving. It can refuse or go away. Your tree and your key are still on your machine.",
    ],
  },
  {
    id: "removing",
    label: "Edit or remove",
    sees: "You press “Edit” or “Remove” on a post of your own. The app says whether it was published: then copies may remain.",
    keys: [
      {
        key: "secret",
        whose: "Your private key",
        does: "An edit signs the next version of the post. A removal signs nothing: it deletes your files.",
      },
      {
        key: "public",
        whose: "Your public key",
        does: "Readers who fetch again check the new version with it and show it as “edited”, or show a placeholder where the post was.",
      },
    ],
    gives: [
      "Only you can do either. Nobody else has your private key, so nobody else can make a version of your content that verifies.",
    ],
    not: [
      "Recall. An earlier version that someone fetched still verifies as yours, and your repository's git history holds every version you pushed.",
      "Control of other people's words. A reply to your post is theirs, in their repository, and it stays when your post goes.",
    ],
  },
  {
    id: "private",
    label: "Write a private post",
    sees: "You choose “Private” and tick the connections who may read the post. Everyone else sees that you published something private, and not what it says or who can read it.",
    keys: [
      {
        key: "secret",
        whose: "Your private key",
        does: "A second key pair, for encryption only, is derived from it, so there is still one file to back up. Your signing key signs the encrypted file as it signs any other.",
      },
      {
        key: "public",
        whose: "Each reader's encryption key",
        does: "Each reader publishes one in their signed profile. The post is encrypted once with a random key, and that key is encrypted once for each reader and once for you.",
      },
    ],
    gives: [
      "Only you and the people you chose can open the post.",
      "Images in the post are encrypted too, each with a random key of its own that is only inside the post.",
      "A message to a person or a group is sealed in the same way, to everyone in the group.",
      "An encryption key separate from the key that is your identity. A leaked encryption key exposes private posts, and does not let anyone sign as you.",
    ],
    not: [
      "It does not hide that you wrote something, when, roughly how large it is, or how many people can read it. Nor does it hide how many images came with it, and roughly how large each is.",
      "It does not expire. The encrypted post stays public for good. If a reader's private key ever leaks it can be opened, and a reader can copy what they read.",
      "It does not protect a leaked private key. ~One leaked private key opens every private post its owner could ever read.~",
      "Nobody who knows cryptography has reviewed it yet. A fault found later cannot be fixed in a post that is already public.",
    ],
  },
];
