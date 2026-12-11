# The nntp2 format, version 1

This is the contract between content repositories and the tools that read
and write them. Any tool that follows it can work with any content
repository. The tools in this repository are one implementation.

## Identities

A user is an Ed25519 key pair, known by their **public key**: the 32-byte
Ed25519 public key as 64 lowercase hex characters. There is no registration
and no username.

## Content repositories

Each user publishes from one git repository of their own. It holds that
user's tree and nothing else: one `<public key>/` directory, containing only
files that user signed. A reader ignores any file in a repository that was
not signed by the repository's user.

```
<public key>/profile.txt                  who this user is, and their connections
<public key>/index.json                   what this user has published
<public key>/<contentid>/<version>.txt    one file for each version of an item
```

By convention the repository is named `<handle>-nntp2`, where the handle is
whatever the user calls themselves. For example, `facetcounter-nntp2`. The
handle is a convenience for people. It proves nothing, and two users can
pick the same one. Identity is always the public key.

## Signed files

Items and profiles share one file layout:

```
sig: <signature, 128 lowercase hex chars>
<header>: <value>
<header>: <value>

The body starts after the first blank line and runs to the end of the file.
```

1. Lines end with `\n`. The first line is `sig: ` followed by the signature.
2. The **signed bytes** are every byte after the first line.
3. `sig` is the author's Ed25519 signature of the signed bytes.
4. Each header is a name, a colon, a space and a value. Names match
   `[a-z0-9-]+`. Values are UTF-8 and hold no `\r` or `\n`. A header may
   appear more than once where its table says so.
5. The first blank line ends the headers. The body is arbitrary bytes.

The signature covers the exact bytes of the file, so there is no canonical
form to compute.

Every signed file has these two headers:

| Header   | Count | Meaning                         |
|----------|-------|---------------------------------|
| `nntp2`  | 1     | Format version. Must be `1`.    |
| `author` | 1     | Public key of the owner and signer. |

## Items

An item is one piece of content: a post, a response or a reaction. Each
version of an item is one signed file.

### Keys

Every version of an item has a key with three parts:

```
<public key>/<contentid>/<version>
```

1. The public key is the author's.
2. `contentid` names one piece of content. The author's tool picks it when
   the content is first created: 32 lowercase hex characters, random. It is
   unique only within that user, and it never changes across edits.
3. `version` is a whole number with no leading zero. The first version is
   `1`, and each edit adds 1.

The key is also the file's path, with `.txt` added. Writing a key is
idempotent: publishing the same version twice writes the same bytes to the
same place.

### Headers

```
sig: <signature>
nntp2: 1
author: <public key>
id: <contentid>
version: 2
created: 2026-12-09T03:57:46Z
type: text/markdown
title: Hello
ref: <public key>/<contentid>

The body.
```

| Header    | Count | Meaning                                                  |
|-----------|-------|----------------------------------------------------------|
| `id`      | 1     | Content id.                                              |
| `version` | 1     | Version of this content, starting at 1.                  |
| `created` | 1     | RFC 3339 time this version was made, as claimed by the author. |
| `type`    | 1     | Media type of the body. `application/x-nntp2-reaction` for a reaction. |
| `title`   | 0–1   | Display title.                                           |
| `ref`     | 0+    | An item this one responds to.                            |

The key is inside the signed bytes, so a valid file cannot be passed off as
a different item, a different version, or another user's work.

### References and responses

A reference takes one of two forms:

```
<public key>/<contentid>              the content, whatever its latest version is
<public key>/<contentid>/<version>    one version of it
```

A response is an ordinary item with one or more `ref` headers. It belongs to
the responder, is signed by the responder, and lives in the responder's own
tree. The author of the original has no say over it and does not need to
know about it.

### Reactions

A reaction is an emoji added to a piece of content. It is an item with:

1. `type: application/x-nntp2-reaction`.
2. Exactly one `ref`.
3. No `title`.
4. A body that is one emoji: UTF-8 text of at most 64 bytes, with no
   whitespace and no control characters, that is a single grapheme
   cluster.

Rules for readers:

1. An item of this type that breaks any of those rules is treated as
   missing. It is not shown as a reply.
2. A user reacts to a piece of content at most once with each emoji. If a
   tree holds the same emoji for the same content more than once, the
   reader counts it once.
3. A reaction belongs to the content its `ref` names, whichever version
   the `ref` gives.
4. To take a reaction back, the user removes the item. As with any
   removal, copies may remain.

### Editing and removing

A user's tree is theirs. They may change or remove anything in it at any time.

1. To edit, publish the next version. Earlier versions may stay or go.
2. To remove, delete the files. This changes what the repository serves
   from now on. It does not reach copies other people already have, and the
   repository's git history still holds every version that was pushed.
3. Nothing stops a user from rewriting a published version in place. The
   signature shows that the author wrote what is there now. It does not show
   that this is what was there before.

## Profiles

`profile.txt` is what a user says about themselves, and their connections:
the public keys whose content they pull. It is a signed file with no `id`
or `version` header, which is what tells it apart from an item.

```
sig: <signature>
nntp2: 1
author: <public key>
handle: facetcounter
updated: 2026-12-09T18:00:00Z
connection: key=<public key> type=pull location=git@github.com:facetcounter/philLapsley-nntp2.git handle=philLapsley alias=phil

Free text about the user goes in the body.
```

| Header       | Count | Meaning                                                    |
|--------------|-------|------------------------------------------------------------|
| `handle`     | 0–1   | What the user calls themselves.                            |
| `updated`    | 1     | RFC 3339 time. A reader prefers the newest profile it has seen. |
| `connection` | 0+    | A connection. See below.                                   |

1. A handle is 1 to 64 letters, digits, `.`, `_` or `-`, and does not start
   with a dot, so it is safe as a directory name.
2. The body is UTF-8 text.

### Connections

A `connection` header says "I pull content from this public key, from this
location". It is signed, it lives in the repository of the person making
it, and they withdraw it by deleting the line.

Its value is fields of the form `name=value`, separated by single spaces.
A value is not empty and holds no spaces. A field splits at its first `=`,
so a value may contain `=`.

| Field      | Count | Meaning                                                     |
|------------|-------|-------------------------------------------------------------|
| `key`      | 1     | Their public key.                                           |
| `type`     | 1     | The kind of connection, matching `[a-z0-9-]+`.              |
| `location` | 1     | Where they publish: a git URL.                              |
| `handle`   | 0–1   | What their profile called them when the connection was made. |
| `alias`    | 0–1   | A name the profile's owner gives them.                      |

1. A field name matches `[a-z0-9-]+` and appears at most once.
2. `handle` and `alias` follow the rules for a handle.
3. A public key appears in at most one `connection` header.
4. The one type so far is `pull`: the owner added the connection, and the
   other user did nothing. A reader treats a type it does not know as
   `pull`.
5. A reader ignores fields it does not know. A tool that rewrites the
   profile keeps them.

## The index

`index.json` lists each content id with its versions, and for the latest
version its `created`, `type`, `title` and `ref` values. Static hosts cannot
list directories, so the index is how a reader finds a user's items over
HTTP.

The index is derived from the items and is not signed. A reader verifies
each item it fetches. An index can leave items out or point at files that
are gone, but it cannot forge an item. A tool that finds the index missing
or stale rebuilds it from the signed files.

## Verifying

Reject an item unless all of these hold:

1. It parses as a signed file, with each required header present once.
2. `nntp2` is a version the reader knows.
3. `sig` is a valid signature of the signed bytes under the `author` key.
4. It is stored at `<author>/<id>/<version>.txt`.
5. `created` is an RFC 3339 time and every `ref` is well formed.

Reject a profile unless all of these hold:

1. It parses as a signed file, with each required header present once.
2. `nntp2` is a version the reader knows.
3. `sig` is a valid signature of the signed bytes under the `author` key.
4. It is stored at `<author>/profile.txt`.
5. It has no `id` header.
6. `updated` is an RFC 3339 time, and the handle and every `connection` header
   are well formed.

A reader treats a rejected file as missing.

## What a reader must tolerate

A user may change or remove anything at any time, so a reader must expect
gaps. None of these is an error, and none of them may stop the rest of a
page or thread from showing:

1. A referenced user is unknown to the reader, or their repository cannot be
   reached.
2. A referenced content id is not in the user's tree.
3. A referenced version is gone, though other versions exist. The reader may
   offer the latest version and must say that it is a different one.
4. An index lists a file that is missing.
5. A profile is missing, or lists a connection whose repository is gone.
6. A file fails verification.

In each case the reader shows a placeholder for what is missing and keeps
everything it does have, including responses to a missing item.

## Changing the format

1. Readers ignore headers they do not know. Unknown headers are still
   covered by the signature.
2. The format grows by adding optional headers and new `type` values. A file
   that was valid before such a change is valid after it.
3. A change that would make an older reader misread a file uses a new value
   in the `nntp2` header. A reader rejects a version it does not know.

## Open questions

1. **Anonymous content.** All content is signed, so all of it has an author.
   Publishing without one is not supported.
2. **Private content.** Content readable by chosen connections only. Each
   profile would publish a separate encryption key. The planned approach and
   its limits are in the [keys-and-encryption skill](../.claude/skills/keys-and-encryption/SKILL.md).
3. **Pinning exact content.** A version number does not prove the content is
   unchanged. A reference could also carry a hash of the version it was
   written against, so a reader can tell when the original was rewritten.
4. **Lost or stolen keys.** There is no rotation or revocation. The key is
   the account.
5. **Finding strangers.** Your connections' profiles say where their
   connections publish. A `ref` to anyone further away names a public key
   with no location.
6. **Connection types.** Only `pull` exists. Types for a connection both
   sides have made, or for the quality of a relationship, are not defined
   yet. They can be added as new `type` values or new fields.
7. **Binary content.** Images and other files could sit in the user's tree
   and be linked from a body, without being items themselves.
