# nntp2

A platform for creating and sharing content, with no server to trust. Content
and responses are static files, signed by their authors, published to GitHub
at first and to any static host later.

Status: design, plus a project skeleton. This README is the plan.

## The idea

1. A **user** is a key pair. The **userid** is the public key.
2. **Content** belongs to a user and is signed by that user.
3. A user can edit or remove their own content at any time. Each edit is a
   new **version**.
4. A **response** is content that refers to other content.
5. A **reference** is a userid, a content id, and optionally a version.
6. The **reader** does the joining: it gathers content from the users it
   knows about and works out which items respond to which.

Anyone can check that an item was written by its author, using only the
files. The host stores and serves files and is trusted for nothing else.

## Design

### Identities

A user is an Ed25519 key pair. The userid is the 32-byte public key as 64
lowercase hex characters. There is no registration and no username.

### Keys

Every item version has a key with three parts:

```
<userid>/<contentid>/<version>
```

1. `userid` is the author's public key.
2. `contentid` names one piece of content. The author's tool picks it when
   the content is first created: 32 lowercase hex characters, random. It is
   unique only within that user, and it never changes across edits.
3. `version` is a whole number. The first version is `1`, and each edit adds 1.

The key is also the file's path. Writing a key is idempotent: publishing the
same version twice writes the same bytes to the same place.

### Items

Each version of an item is one file.

```
sig: <signature, 128 lowercase hex chars>
nntp2: 1
author: <userid>
id: <contentid>
version: 2
created: 2026-12-09T03:57:46Z
type: text/markdown
title: Hello
ref: <userid>/<contentid>

The body starts after the first blank line and runs to the end of the file.
```

1. The **signed bytes** are every byte after the first line.
2. `sig` is the author's Ed25519 signature of the signed bytes.
3. The key is inside the signed bytes, so a valid file cannot be passed off
   as a different item, a different version, or another user's work.

The signature covers the exact bytes of the file, so there is no canonical
form to compute.

| Header    | Count | Meaning                                                  |
|-----------|-------|----------------------------------------------------------|
| `nntp2`   | 1     | Format version.                                          |
| `author`  | 1     | Userid of the owner and signer.                          |
| `id`      | 1     | Content id.                                              |
| `version` | 1     | Version of this content, starting at 1.                  |
| `created` | 1     | RFC 3339 time this version was made, as claimed by the author. |
| `type`    | 1     | Media type of the body.                                  |
| `title`   | 0–1   | Display title.                                           |
| `ref`     | 0+    | An item this one responds to.                            |

Readers ignore headers they do not know.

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
2. To remove, delete the files.
3. Nothing stops a user from rewriting a published version in place. The
   signature shows that the author wrote what is there now. It does not show
   that this is what was there before.

### A user's tree

```
<userid>/index.json                       what this user has published
<userid>/<contentid>/<version>.txt        one file for each version
```

`index.json` lists each content id with its versions, and for the latest
version its `created`, `type`, `title` and `ref` values. Static hosts cannot
list directories, so the index is how a reader finds a user's items. The
index is derived from the items and is not signed. A reader verifies each
item it fetches. An index can leave items out or point at files that are
gone, but it cannot forge an item.

A repository can hold one user's tree or many. A copy of a tree is as good as
the original because it verifies the same way.

### The reader

The reader holds a list of users and where each one publishes. It fetches
their indexes, verifies the items it shows, and builds threads by matching
`ref` headers against the keys it has seen. A response shows up for a reader
only if that reader knows about the responder.

Readers must expect gaps. None of these is an error, and none of them may
stop the rest of a page or thread from showing:

1. A referenced user is unknown to the reader, or their tree cannot be reached.
2. A referenced content id is not in the user's tree.
3. A referenced version is gone, though other versions exist. The reader may
   offer the latest version and must say that it is a different one.
4. An index lists a file that is missing.
5. A file fails verification. The reader treats it as missing.

In each case the reader shows a placeholder for the missing item and keeps
everything it does have, including responses to the missing item.

### Verifying an item

Reject a file unless all of these hold:

1. It parses, with each required header present once.
2. `sig` is a valid signature of the signed bytes under the `author` key.
3. It is stored at `<author>/<id>/<version>.txt`.
4. `created` parses and every `ref` is well formed.

## Implementation plan

TypeScript throughout, on current Node, so that the command-line tool and
the browser reader share one implementation of the format.

```
src/item.ts      parse, sign, verify (no Node or DOM dependencies)
src/store.ts     read and write a user's tree, build index.json
src/cli.ts       the nntp2 command
web/             static reader: fetches trees, verifies items, shows threads
test/
```

Planned commands:

```
nntp2 keygen                                  create an identity
nntp2 post -title "Hello" -m "First post"     prints <userid>/<contentid>/1
nntp2 edit <contentid> -m "Fixed post"        publishes the next version
nntp2 remove <contentid>[/<version>]          deletes content, or one version
nntp2 reply <ref> -m "Nice"                   respond to an item
nntp2 verify                                  check every file in the tree
nntp2 publish                                 verify, rebuild index.json, git commit, git push
```

Order of work:

1. `item.ts` with tests: round trip, and every kind of tampering is rejected.
2. `store.ts` and the CLI, publishing to a GitHub repository.
3. The browser reader, served by GitHub Pages, with tests for every gap
   listed under "The reader".

## Development

Tool versions are pinned in `mise.toml` and managed by [mise](https://mise.jdx.dev/).

```
mise install         # installs the pinned Node
npm install
npm run check        # type check, then tests
```

Node runs the TypeScript directly, so there is no build step. `tsc` only
checks types. Tests use Node's built-in test runner.

## Open questions

1. **How a reader learns where a user publishes.** A userid alone does not
   say which repository to fetch. The reader's list could be typed in by
   hand, shared as a file, or grown from hints carried in `ref` headers.
2. **Display names and profiles.** A userid is 64 hex characters. A profile
   could be an item with its own `type`.
3. **Pinning exact content.** A version number does not prove the content is
   unchanged. A reference could also carry a hash of the version it was
   written against, so a reader can tell when the original was rewritten.
4. **Lost or stolen keys.** There is no rotation or revocation. The key is
   the account.
5. **Binary content.** Images and other files could sit in the user's tree
   and be linked from a body, without being items themselves.
6. **Keys in the browser.** Writing from a web page means holding a private
   key in the browser and a token that can push to GitHub.
