# nntp2

A platform for creating and sharing content, with no server to trust. Content
and responses are static files, signed by their authors, published to GitHub
at first and to any static host later.

Status: the file format is implemented and tested. The command-line tool and
the reader are not written yet. This README is the plan.

## The idea

1. A **user** is a key pair. The **userid** is the public key.
2. A user's **content** is everything they publish: posts, responses,
   reactions, their profile and their friends list. It all lives in that
   user's own content repository, and all of it is signed by the user.
3. A user may change their content repository in any way, at any time,
   including taking it off the internet. Each edit to an item is a new
   **version**.
4. Publishing is permanent. You can change or remove your own copy, but you
   do not control what other people do with what you already made public.
5. A **response** is content that refers to other content. So is a reaction.
6. A **reference** is a userid, a content id, and optionally a version.
7. The **reader** does the joining: it gathers content from the users it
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
2. To remove, delete the files. This changes what the repository serves
   from now on. It does not reach copies other people already have, and the
   repository's git history still holds every version that was pushed.
3. Nothing stops a user from rewriting a published version in place. The
   signature shows that the author wrote what is there now. It does not show
   that this is what was there before.

### A user's tree

```
<userid>/profile.txt                      who this user is, and their friends
<userid>/index.json                       what this user has published
<userid>/<contentid>/<version>.txt        one file for each version
```

`index.json` lists each content id with its versions, and for the latest
version its `created`, `type`, `title` and `ref` values. Static hosts cannot
list directories, so the index is how a reader finds a user's items. The
index is derived from the items and is not signed. A reader verifies each
item it fetches. An index can leave items out or point at files that are
gone, but it cannot forge an item.

### Profiles and friends

`profile.txt` is what a user says about themselves. It uses the same signed
format as an item, with different headers, and no `id` or `version`:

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
| `nntp2`   | 1     | Format version.                                            |
| `author`  | 1     | Userid of the owner and signer.                            |
| `handle`  | 0–1   | What the user calls themselves.                            |
| `updated` | 1     | RFC 3339 time. A reader prefers the newest profile it has seen. |
| `friend`  | 0+    | A friend: their userid, the owner's name for them, and the git URL where they publish. |

Handles and friends' names are 1 to 64 letters, digits, `.`, `_` or `-`,
and do not start with a dot, so they are safe as directory names.

A `friend` line is a signed statement: "this key is my friend, and I call
them this". It lives in the repository of the person making it, so they can
withdraw it by deleting the line. Nobody hands out signed certificates.

### Trust

There are three separate questions, and they have different answers.

1. **Did this key write this?** The signature answers it. No trust is needed.
2. **Is this key really my friend?** Only you can answer it. You get a
   friend's repository URL or userid from them directly, once. The tool
   records the userid in your friends list and warns you if that repository
   ever shows a different one.
3. **Do I want to see what this key writes?** Your friends list answers it.
   You can read any public repository, but by default the reader shows
   responses from your friends and from their friends, and hides strangers.

Following and friendship are different. Following is private: a clone in
`my-friends/`. Friendship is public: a `friend` line in your profile.
Two users are mutual friends when each lists the other, which a reader checks
by reading both profiles.

Names come from friends lists, never from what a stranger claims. The reader
shows a friend under the name you gave them. It shows a friend of a friend as
"alice calls this key bob". A stranger who takes a friend's handle appears in
nobody's list, so the reader has no name to show for them.

### Code and content

There are two kinds of repository, and they are kept apart.

1. This repository is code: the authoring tools and the reader. It holds
   nothing about any particular person. Most users never change it.
2. A content repository holds one person's identity and content: their key
   file, profile, friends list and items.

The file format described here is the contract between them. A user can
upgrade this code, run a different version, or use another tool entirely,
and their content repository keeps working.

### Content repositories

Each user publishes from one git repository of their own. It holds that
user's tree and nothing else: one `<userid>/` directory, containing only
items that user signed. A reader ignores any file in a repository that was
not signed by the repository's user.

By convention the repository is named `<handle>-nntp2`, where the handle is
whatever the user calls themselves. For example, `facetcounter-nntp2`. The
handle is a convenience for people. It proves nothing, and two users can
pick the same one. Identity is always the userid.

Content repositories are separate from this code repository.

### Workspace

To read and write, you check out content repositories inside your copy of
this code repository:

```
nntp2/                      this repository: code only
  config/default.json       where things are (see Configuration)
  me/                       a clone of your own content repository
    identity.key            your private key, ignored by git
    <your userid>/...
  my-friends/
    alice/                  a clone of alice-nntp2
    bob/                    a clone of bob-nntp2
```

1. `me/` and `my-friends/` are ordinary clones, each with its own history.
   This repository ignores everything inside them, so content changes never
   show up as code changes.
2. `me/` is not in this repository at all. It exists once you clone your
   content repository there. `my-friends/` is kept in place by a `.gitkeep`.
3. Your friends list is the `friend` lines in your profile. `my-friends/`
   holds a clone for each of them, in a directory named with your name for
   them. It can also hold clones of people you follow without listing.
4. `me/identity.key` is your private key. It stays with your content
   repository because it is part of your identity, but it must never be
   committed: the repository is public. Its `.gitignore` lists the key file,
   and the tool refuses to publish if git is not ignoring it.

### The reader

The reader works from your own tree and your friends' trees. It verifies the
items it shows and builds threads by matching `ref` headers against the keys
it has seen. A response shows up for a reader only if that reader follows
the responder.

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

This reader shows each friend's content as it stands in the newest copy it
has fetched, so edits and removals take effect on the next fetch. If a
friend's repository cannot be reached, it keeps showing the last copy and
says when that was fetched. Other readers may choose differently.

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
src/keys.ts      identities, signing and verifying (WebCrypto)
src/signed.ts    the signed file format shared by items and profiles
src/item.ts      items
src/profile.ts   profiles and friends lists
src/ref.ts       references
src/store.ts     read and write a user's tree, build index.json
src/config.ts    configuration (command-line tool only)
src/cli.ts       the nntp2 command

Everything above `store.ts` is written and tested, and runs in Node and in a
browser. `store.ts`, `cli.ts` and `web/` are not written yet.
web/             static reader: fetches trees, verifies items, shows threads
test/
```

Planned commands:

```
nntp2 keygen                                  create an identity
nntp2 init <git-url>                          clone your content repository into me/
nntp2 friend add <git-url> [name]             clone a friend and list them in your profile
nntp2 friend remove <name>                    unlist a friend and delete the clone
nntp2 pull                                    fetch new content from every friend
nntp2 post -title "Hello" -m "First post"     prints <userid>/<contentid>/1
nntp2 edit <contentid> -m "Fixed post"        publishes the next version
nntp2 remove <contentid>[/<version>]          deletes content, or one version
nntp2 reply <ref> -m "Nice"                   respond to an item
nntp2 verify                                  check every file in every tree
nntp2 publish                                 verify, rebuild index.json, commit and push me/
```

Order of work:

1. Done: the signed format, items and profiles, with tests that every kind
   of tampering is rejected.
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

Guidelines for working on each part of the code are in
[docs/skills/](docs/skills/README.md). They are written for coding agents and
for people.

### Configuration

Configuration uses the [`config`](https://www.npmjs.com/package/config)
module and lives in `config/`. Relative paths start at the root of this
repository, wherever the tool is run from. The key file is the exception: a
relative path starts at `me.dir`, so the key stays with your content
repository. A leading `~` means your home directory.

| Setting            | Default        | Environment variable |
|--------------------|----------------|----------------------|
| `me.dir`           | `me`           | `NNTP2_ME_DIR`       |
| `friends.dir`      | `my-friends`   | `NNTP2_FRIENDS_DIR`  |
| `identity.keyFile` | `identity.key` | `NNTP2_KEY_FILE`     |

To change a setting on your machine, create `config/local.json` with just the
values that differ. Git ignores it.

Only the command-line tool reads configuration, through `src/config.ts`. The
rest of the code takes paths as arguments, so it can also run in a browser.

## Open questions

1. **Anonymous content.** All content is signed, so all of it has an author.
   Publishing without one is not supported.
2. **Reactions.** A reaction is an item that refers to another item. Its
   `type` and what its body holds are not defined yet.
3. **Two friends with the same name.** You name your own friends, so you can
   avoid it. Two friends of friends can still share a name, and the reader
   has to show them apart.
4. **Finding strangers.** Friends' profiles say where friends of friends
   publish. A `ref` to anyone further away names a userid with no location.
5. **Private content.** Content readable by chosen friends only. Each
   profile would publish a separate encryption key. The planned approach and
   its limits are in [docs/skills/keys-and-encryption.md](docs/skills/keys-and-encryption.md).
6. **Pinning exact content.** A version number does not prove the content is
   unchanged. A reference could also carry a hash of the version it was
   written against, so a reader can tell when the original was rewritten.
7. **Lost or stolen keys.** There is no rotation or revocation. The key is
   the account.
8. **Binary content.** Images and other files could sit in the user's tree
   and be linked from a body, without being items themselves.
9. **Keys in the browser.** Writing from a web page means holding a private
   key in the browser and a token that can push to GitHub.
