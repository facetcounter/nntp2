---
name: keys-and-encryption
description: Read this when you change `src/keys.ts`, add anything that signs, verifies, encrypts or decrypts, or touch how the key file is read or written.
---

# Keys and encryption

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
   `checkKeyIgnored` in `src/store.ts`, which stops unless git ignores the key
   file and does not track it. `createKeyFile` adds the `.gitignore` entry
   and runs the same check before it writes the key.
4. Never write the secret anywhere else. Not in logs, error messages, test
   output, the profile, an item, or any other file.
5. Never overwrite an existing key file. A lost secret is a lost identity,
   and nothing can recover it. `createKeyFile` checks first and then writes
   with the `wx` flag, so a file that appears in between is not replaced.
6. Create the key file readable by its owner only (mode `0600`).
7. Tests make their own identities with `newIdentity`. Never read the real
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
   `readProfile` call `verifySigned` first. A new reader must do the same.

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

## Not built yet: encryption

Nothing below exists in the code. Follow it when you build it.

1. Derive the encryption key from the same secret as the signing key, using
   HKDF-SHA-256 with a label that includes a number, starting at 1. The user
   then has two keys and still has one file to back up.
2. To replace the encryption key, derive it again with the next number. This
   protects against a leaked encryption key. It does not protect against a
   leaked secret, which gives away every key derived from it.
3. Publish the encryption public key in the profile, in an `encrypt` header.
   The profile's signature is what ties the encryption key to the public key.
   Never accept an encryption key from anywhere else.
4. Encrypt content once with a random key, then encrypt that key separately
   to each reader. Include the author as a reader, or they cannot read their
   own content.
5. Keep old encryption keys derivable. Content encrypted to an old key stays
   in the repository and the user still expects to read it.

Encryption hides the body and nothing else. Never tell a user it does more.

1. Anyone can see that the author published something, when, how large it
   is, and which keys can open it.
2. Content repositories keep their history. If an encryption key leaks,
   everything ever encrypted to it can be read, including content the author
   has since removed.
