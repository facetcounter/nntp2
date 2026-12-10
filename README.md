# nntp2

A platform for creating and sharing content, with no server to trust. Content
and responses are static files, signed by their authors, published to GitHub
at first and to any static host later.

Status: the file format is implemented and tested. The command-line tool and
the reader are not written yet.

| Document                                 | What it covers                              |
|------------------------------------------|---------------------------------------------|
| This README                              | What nntp2 is, how it is arranged, how to work on it |
| [docs/format.md](docs/format.md)         | The file format: what is in a content repository |
| [docs/skills/](docs/skills/README.md)    | Guidelines for changing the code, for coding agents and for people |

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

## How it is arranged

### Code and content

There are two kinds of repository, and they are kept apart.

1. This repository is code: the authoring tools and the reader. It holds
   nothing about any particular person. Most users never change it.
2. A content repository holds one person's identity and content: their key
   file, profile, friends list and items. By convention it is named
   `<handle>-nntp2`.

The [file format](docs/format.md) is the contract between them. A user can
upgrade this code, run a different version, or use another tool entirely,
and their content repository keeps working.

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

1. `me/` and the directories in `my-friends/` are ordinary clones, each with
   its own history. This repository ignores everything inside them, so
   content changes never show up as code changes.
2. `me/` is not in this repository at all. It exists once you clone your
   content repository there. `my-friends/` is kept in place by a `.gitkeep`.
3. Your friends list is the `friend` lines in your profile. `my-friends/`
   holds a clone for each of them, in a directory named with your name for
   them. It can also hold clones of people you follow without listing.
4. `me/identity.key` is your private key. It stays with your content
   repository because it is part of your identity, but it must never be
   committed: the repository is public. Its `.gitignore` lists the key file,
   and the tool refuses to publish if git is not ignoring it.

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
`my-friends/`. Friendship is public: a `friend` line in your profile. Two
users are mutual friends when each lists the other, which the reader checks
by reading both profiles.

Names come from friends lists, never from what a stranger claims. The reader
shows a friend under the name you gave them. It shows a friend of a friend as
"alice calls this key bob". A stranger who takes a friend's handle appears in
nobody's list, so the reader has no name to show for them.

### The reader

The reader works from your own tree and your friends' trees. It verifies the
items it shows and builds threads by matching `ref` headers against the keys
it has seen. A response shows up for a reader only if that reader follows
the responder.

Content can be missing at any time. The reader shows a placeholder for what
is missing and keeps everything else. The cases are listed under "What a
reader must tolerate" in the [format](docs/format.md).

The reader shows each friend's content as it stands in the newest copy it
has fetched, so edits and removals take effect on the next fetch. If a
friend's repository cannot be reached, it keeps showing the last copy and
says when that was fetched. Other readers may choose differently.

## Implementation plan

TypeScript throughout, on current Node, so that the command-line tool and
the browser reader share one implementation of the format.

```
src/keys.ts      identities, signing and verifying (WebCrypto)
src/signed.ts    the signed file layout shared by items and profiles
src/item.ts      items
src/profile.ts   profiles and friends lists
src/ref.ts       references
src/config.ts    configuration (command-line tool only)
src/store.ts     read and write a user's tree, build index.json   (not written)
src/cli.ts       the nntp2 command                                (not written)
web/             static reader: verifies items, shows threads     (not written)
test/
```

The format code (`keys`, `signed`, `item`, `profile`, `ref`) runs in Node
and in a browser.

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
3. The browser reader, served by GitHub Pages, with tests for every case
   under "What a reader must tolerate".

## Development

Tool versions are pinned in `mise.toml` and managed by [mise](https://mise.jdx.dev/).

```
mise install         # installs the pinned Node
npm install
npm run check        # type check, then tests
```

Node runs the TypeScript directly, so there is no build step. `tsc` only
checks types. Tests use Node's built-in test runner.

Read the [skill](docs/skills/README.md) for a subject before changing code
in it.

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

Questions about the file format are at the end of [docs/format.md](docs/format.md).
These are about the tools.

1. **Two friends with the same name.** You name your own friends, so you can
   avoid it. Two friends of friends can still share a name, and the reader
   has to show them apart.
2. **Keys in the browser.** Writing from a web page means holding a private
   key in the browser and a token that can push to GitHub.
