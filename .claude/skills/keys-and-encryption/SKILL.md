---
name: keys-and-encryption
description: Read this when you change `src/keys.ts`, `src/seal.ts` or `src/private.ts`, add anything that signs, verifies, encrypts or decrypts, or touch how the key file is read or written.
---

# Keys and encryption

The [crypto-review skill](../crypto-review/SKILL.md) checks whether each
promise below holds. The user can ask for it with `/crypto-review`.

## Identity

1. A user is an Ed25519 key pair, known by their public key: 64 lowercase
   hex characters. See `PUBLIC_KEY` in `src/keys.ts`.
2. The public key is the user's identity and cannot change. There is no rotation
   and no revocation. Do not design a feature that assumes either.
3. The secret is 32 random bytes, written as 64 lowercase hex characters.
   `loadIdentity` turns it into an `Identity`, and `newIdentity` makes a
   fresh one.

## The secret

1. The secret lives in one place: the key file named by `identity.keyFile`
   in the configuration: `identity.key` in the user's content repository by
   default. It sits in the
   working directory of the user's content repository, because it is part of
   their identity and must not depend on the code repository.
2. The key file must never be committed. The content repository is public,
   and its history cannot be taken back. The content repository's
   `.gitignore` must list `identity.key`.
3. Before any command commits or pushes a content repository, it must call
   `keyState` in `src/own/keyfile.ts` and stop on its problems. It checks that
   git ignores the key file and does not track it, and that no commit which is
   not published holds the key. What git tracks now is not enough: a push
   sends every commit, and one keeps the key after a later one removes it.
   Before a push, call `keyInUnpushed` for the commit, and push that commit by
   its hash. `createKeyFile` adds the `.gitignore` entry and runs
   `checkKeyIgnored` before it writes the key. Ask `keyPathIn` whether the key
   file is in the content repository, and never compare the two paths as text:
   either can go through a symbolic link.
4. Never write the secret anywhere else. Not in logs, error messages, test
   output, the profile, an item, or any other file.
5. Never overwrite an existing key file. A lost secret is a lost identity,
   and nothing can recover it. `createKeyFile` checks first and then writes
   with the `wx` flag, so a file that appears in between is not replaced.
6. Create the key file readable by its owner only, with `createKeyFile`. The
   mode `0600` does that, except on Windows, which ignores it. There `icacls`
   takes every permission but the user's own off the file while it is still
   empty, and the secret is written after that. If it fails, there is no key
   file. Keep the file open in between, so that nobody can put another in its
   place.
7. Never make a key for a content repository that belongs to another one. Nobody
   can connect to a repository with two users. `createKeyFile` refuses when any
   `<public key>/` tree is committed. A key file for another key than the
   committed tree is the stage `wrong-key`, and `identityOf` refuses there, so
   that nothing is signed with it. Do not show a command that writes over that
   file: it may be the only copy.
8. Tests make their own identities with `newIdentity`. Never read the real
   key file in a test.

## Signing and verifying

1. Use WebCrypto (`crypto.subtle`) and nothing else. `src/keys.ts` must run
   unchanged in Node and in a browser, so it must not import `node:crypto`
   or any other Node module.
2. Sign and verify the exact bytes of the file. Never parse a file and sign
   or verify a rebuilt copy. Two programs can rebuild the same content into
   different bytes, and then valid files fail to verify.
3. `verify` returns `false` for any bad input and never throws. Keep it that
   way. Callers treat a file that fails verification as missing, and an
   exception from a malformed key would turn one bad file into a crash.
4. Check a signature before using anything else in the file. `readItem` and
   `readProfile` call `readSigned` first, which also takes an older file
   forward once its signature is checked. A new reader must do the same.

## Signing and encryption use separate keys

1. Do not use the public key for encryption, and do not convert it to an
   encryption key. The conversion from Ed25519 to X25519 exists and is
   believed safe, but it gives the two keys one lifetime, and they need
   different ones.
2. An encryption key has to be replaceable. The public key cannot change. With a
   separate key, a user replaces the encryption key by publishing a new one
   in their profile, and keeps their identity.
3. A leaked key should do limited damage. With one key, a thief can both
   sign as the user and read everything ever sent to them. With two, a
   leaked encryption key exposes private content and nothing else.
4. The two keys are handled differently. A decryption key has to be on every
   device where the user reads. A signing key is needed only where they
   write, and can be kept somewhere safer.
5. WebCrypto cannot do the conversion, so using one key would add a
   dependency to code that otherwise has none.

## Encryption

1. Derive the key with `encryptionOf` in `src/seal.ts`, from the same secret as
   the signing key. The user then has two keys and one file to back up. The
   secret rules above hold for the private half as well: keep it a `CryptoKey`
   that cannot be extracted, and never send it to the browser.
2. Take a reader's encryption key only from the `encrypt` header of their
   verified profile, through `encryptKey` in `src/profile.ts`. The profile's
   signature is what ties it to their public key. It does not show that they
   hold the private half: a reader can publish someone else's encryption key as
   their own, and what is sealed to them then opens for that person.
3. The bytes are defined under "Private items" in the
   [format](../../../docs/format.md). Never change what `src/seal.ts` writes or
   accepts. What is published stays, and a file in `test/formats/` has to open
   for ever. Another way of sealing is a new `type`.
4. Never let a key encrypt two things. The nonce is all zeros, and two texts
   under one key show each other, to anyone who has both files. `seal` makes a
   new content key, and `sealAfter` makes the salt itself. Never add a way to
   give it either.
5. Seal again with `again`, for the same readers, only to bring a file forward
   to a newer format. An edit is a new version, with a new content key and new
   slots.
6. Always make the author a reader, as `sealContent` in `src/private.ts` does,
   or they cannot read their own post.
7. Keep `src/seal.ts` free of what an item is, and `src/private.ts` free of
   files. Both run in Node and in a browser, as `src/keys.ts` does.
8. Open a private item only through `readItem`, which checks the signature
   first. Someone else's slot is no error: `open` returns undefined for an item
   that is not for this user, and throws `InvalidFile` for one that is and
   breaks a rule.
9. Never write opened text to a file, a log or an error message. `openContent`
   remembers it in memory, by the hash of the file, and nothing else may keep
   it but `src/own/memory.ts`, which keeps the last private memory that the
   process opened. A cache on disk would outlive the post, and `me/` is
   published. The one exception is the copy of the look and the two themes in
   the browser, `LOOK` in `app/web/useKept.ts`: the page needs its colours
   before the server answers, and a theme tells nobody anything. Add nothing to
   it.
10. Encrypt a file only with `sealImage` in `src/image.ts`, which cleans the image
    and calls `sealFile`. `sealFile` makes the file key itself. Never add a way to
    give it one: the nonce is zeros here too. An edit names the same file with the
    same key again, and encrypts nothing.
11. Keep a file key in the `file` header of the inner item and in the opened
    `Item`, and nowhere else: not in an address, a view, a log, an error or a file.
    `file get` takes the item that names the file, and the server finds the key.
12. A sealed file begins with `commit`, which ties it to one key. Check it before
    decrypting, as `openFile` does. Without it an author could make one file that
    opens as two pictures, and change what a trust mark is on.
13. Show who can read an item with `whoCanRead` in `src/privacy.ts`. A slot
    does not say whose it is, so the list is the author's word, and the text
    has to say so. The author can be wrong as well, as rule 2 says.
14. Never make a new label that is an older one with more after it, such as
    `nntp2 private post 10` beside `nntp2 private post 1`. Give what follows a
    new label a fixed length, or put a separator before it. Otherwise two
    different inputs can give the same bytes, and so the same key. The post
    keys of an item and of the private memory have nothing between the label
    and what follows. Only the public key there, always 64 characters before
    the first `/`, keeps them apart from a longer label, so never loosen
    `PUBLIC_KEY` in `src/keys.ts`.

The private memory is sealed too. The [private-memory skill](../private-memory/SKILL.md)
has its rules.

### What to tell a user

Never tell a user that encryption does more than this.

1. Anyone can see that the author published something private, when, its size
   to the nearest power of two, and how many keys can open it, though not whose
   they are. Of a sealed file they see that it is there, when it was added, with
   which private item, and its size to the nearest power of two, from 262,144
   bytes. They do not see its kind, its description or whether two are the same
   picture.
2. Content repositories keep their history. If a user's secret or encryption
   key leaks, everything ever encrypted to it can be read, including content
   the author has since removed.
3. A reader can copy what they read, and can prove to anyone what the author
   wrote. The signature covers the sealed bytes, and `commit` ties them to one
   content key, so publishing that key is the proof.

## Not built yet: replacing an encryption key

1. To replace the encryption key, derive it again with the next number in the
   label, `nntp2 encrypt 2`, and publish that. This protects against a leaked
   encryption key. It does not protect against a leaked secret, which gives
   away every key derived from it.
2. Keep old encryption keys derivable, and try each on every slot. Content
   encrypted to an old key stays in the repository, and the user still expects
   to read it.
