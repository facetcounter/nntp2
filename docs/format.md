# The nntp2 format, version 1

This is the contract between content repositories and the tools that read
and write them. Any tool that follows it can work with any content
repository. The tools in this repository are one implementation.

## Identities

A user is an Ed25519 key pair. The **userid** is the 32-byte public key as
64 lowercase hex characters. There is no registration and no username.

## Content repositories

Each user publishes from one git repository of their own. It holds that
user's tree and nothing else: one `<userid>/` directory, containing only
files that user signed. A reader ignores any file in a repository that was
not signed by the repository's user.

```
<userid>/profile.txt                      who this user is, and their friends
<userid>/index.json                       what this user has published
<userid>/<contentid>/<version>.txt        one file for each version of an item
```

By convention the repository is named `<handle>-nntp2`, where the handle is
whatever the user calls themselves. For example, `facetcounter-nntp2`. The
handle is a convenience for people. It proves nothing, and two users can
pick the same one. Identity is always the userid.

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
| `author` | 1     | Userid of the owner and signer. |

## Items

An item is one piece of content: a post, a response or a reaction. Each
version of an item is one signed file.

### Keys

Every version of an item has a key with three parts:

```
<userid>/<contentid>/<version>
```

1. `userid` is the author's public key.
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
author: <userid>
id: <contentid>
version: 2
created: 2026-12-09T03:57:46Z
type: text/markdown
title: Hello
ref: <userid>/<contentid>

The body.
```

| Header    | Count | Meaning                                                  |
|-----------|-------|----------------------------------------------------------|
| `id`      | 1     | Content id.                                              |
| `version` | 1     | Version of this content, starting at 1.                  |
| `created` | 1     | RFC 3339 time this version was made, as claimed by the author. |
| `type`    | 1     | Media type of the body.                                  |
| `title`   | 0–1   | Display title.                                           |
| `ref`     | 0+    | An item this one responds to.                            |

The key is inside the signed bytes, so a valid file cannot be passed off as
a different item, a different version, or another user's work.

### References and responses

A reference takes one of two forms:

```
<userid>/<contentid>              the content, whatever its latest version is
<userid>/<contentid>/<version>    one version of it
```

A response is an ordinary item with one or more `ref` headers. It belongs to
the responder, is signed by the responder, and lives in the responder's own
tree. The author of the original has no say over it and does not need to
know about it.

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

`profile.txt` is what a user says about themselves, and who their friends
are. It is a signed file with no `id` or `version` header, which is what
tells it apart from an item.

```
sig: <signature>
nntp2: 1
author: <userid>
handle: facetcounter
updated: 2026-12-09T18:00:00Z
friend: <userid> alice git@github.com:alice/alice-nntp2.git

Free text about the user goes in the body.
```

| Header    | Count | Meaning                                                    |
|-----------|-------|------------------------------------------------------------|
| `handle`  | 0–1   | What the user calls themselves.                            |
| `updated` | 1     | RFC 3339 time. A reader prefers the newest profile it has seen. |
| `friend`  | 0+    | A friend: their userid, the owner's name for them, and the git URL where they publish, separated by single spaces. |

1. Handles and friends' names are 1 to 64 letters, digits, `.`, `_` or `-`,
   and do not start with a dot, so they are safe as directory names.
2. A userid appears in at most one `friend` header.
3. The body is UTF-8 text.

A `friend` header is a signed statement: "this key is my friend, and I call
them this". It lives in the repository of the person making it, so they can
withdraw it by deleting the line. Nobody hands out signed certificates. Two
users are mutual friends when each lists the other.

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
6. `updated` is an RFC 3339 time, and the handle and every `friend` header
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
5. A profile is missing, or lists a friend whose repository is gone.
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

1. **Reactions.** A reaction is an item that refers to another item. Its
   `type` and what its body holds are not defined yet.
2. **Anonymous content.** All content is signed, so all of it has an author.
   Publishing without one is not supported.
3. **Private content.** Content readable by chosen friends only. Each
   profile would publish a separate encryption key. The planned approach and
   its limits are in the [keys-and-encryption skill](../.claude/skills/keys-and-encryption/SKILL.md).
4. **Pinning exact content.** A version number does not prove the content is
   unchanged. A reference could also carry a hash of the version it was
   written against, so a reader can tell when the original was rewritten.
5. **Lost or stolen keys.** There is no rotation or revocation. The key is
   the account.
6. **Finding strangers.** Friends' profiles say where friends of friends
   publish. A `ref` to anyone further away names a userid with no location.
7. **Binary content.** Images and other files could sit in the user's tree
   and be linked from a body, without being items themselves.
