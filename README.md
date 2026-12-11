# nntp2

A platform for creating and sharing content, with no server to trust. Content
and responses are static files, signed by their authors, published to GitHub
at first and to any static host later.

Status: the file format is implemented and tested. The command-line tool has
`keygen` and `profile`. The rest of the tool and the reader are not written
yet.

| Document                                 | What it covers                              |
|------------------------------------------|---------------------------------------------|
| This README                              | What nntp2 is, how it is arranged, how to work on it |
| [docs/format.md](docs/format.md)         | The file format: what is in a content repository |
| [.claude/skills/](.claude/skills/README.md) | Guidelines for changing the code, for coding agents and for people |
| [plans/](plans/)                         | Work not done yet: stubs in `todo/`, plans in `ready/`, finished work in `done/` |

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
src/git.ts       checks that git ignores the key file              (command-line tool only)
src/store.ts     the key file, and reading and writing your profile (index.json not written)
src/cli.ts       the nntp2 command                                 (keygen and profile only)
app/server.ts    the local app's backend: a small Node HTTP server (not written)
app/web/         the local app's React front end                   (not written)
web/             static reader: verifies items, shows threads     (not written)
test/
```

The format code (`keys`, `signed`, `item`, `profile`, `ref`) runs in Node
and in a browser.

Commands. Run them with `node src/cli.ts <command>`. Only `keygen` and
`profile` are written.

```
nntp2 keygen                                  create an identity
nntp2 profile [--handle <h>] [--bio <text>]   show your profile, or change and sign it
nntp2 init <git-url>                          clone your content repository into me/
nntp2 friend add <git-url> [name]             clone a friend and list them in your profile
nntp2 friend remove <name>                    unlist a friend and delete the clone
nntp2 pull                                    fetch new content from every friend
nntp2 post --title "Hello" -m "First post"     prints <userid>/<contentid>/1
nntp2 edit <contentid> -m "Fixed post"        publishes the next version
nntp2 remove <contentid>[/<version>]          deletes content, or one version
nntp2 reply <ref> -m "Nice"                   respond to an item
nntp2 verify                                  check every file in every tree
nntp2 publish                                 verify, rebuild index.json, commit and push me/
```

1. `keygen` makes the key file. It never overwrites one. Before it writes
   the key, it adds the key file to the content repository's `.gitignore`
   if git does not already ignore it, then checks that git ignores it.
2. `profile` with no options prints your profile. With options it writes
   `<userid>/profile.txt` again with a new `updated` time, keeping the
   friends, the bio and any headers it does not know. It does not commit or
   push.

### The local app

The local app is a GUI for everything the command-line tool does. It is how
we try out each feature as it is built. It runs on your own machine, acts as
the user whose content repository is at `me.dir`, and does all its work
through `src/store.ts` and `src/git.ts`, the same code as the commands.

```
cd ~/work/nntp2
npm install
npm start                   opens http://localhost:4000
```

`npm start` runs one Node process. It serves the JSON API under `/api/` and
the React front end, built by Vite, with live reload while you edit.

When it opens, the app works out who you are and shows the first step that
is not done yet:

1. **No content repository.** `me/` is missing or is not a git repository.
   The app says to create a `<handle>-nntp2` repository on GitHub and clone
   it into `me/`, and shows the command.
2. **No key.** `me/` exists but `identity.key` does not. The app offers two
   ways forward. "Create a new identity" runs the same code as
   `nntp2 keygen`. "I already have a key" says to copy your backed-up key
   file to `me/identity.key` and press "Check again". The secret never
   passes through the browser.
3. **No profile.** The app shows your userid and asks for a handle and an
   optional bio, then signs and writes the profile.
4. **Ready.** The app shows your profile and your friends.

Getting your friends:

1. Your friends are the `friend` lines in your profile. For each one, the
   app clones the friend's repository into `my-friends/<name>` if it is not
   there, and fetches it if it is. "Refresh" does it again.
2. For each friend the app shows their verified profile, when the clone was
   last fetched, and a warning if the profile is missing, fails
   verification, or is signed by a different userid than your friend line
   says.
3. A clone in `my-friends/` that is not in your friends list is someone you
   follow. The app lists them separately.
4. A friend whose repository cannot be reached keeps showing the last copy,
   with the time it was fetched. See "The reader".

Rules for the app:

1. The server listens on `127.0.0.1` only, and refuses requests whose `Host`
   or `Origin` is not that address or `localhost`. A web page you visit in
   another tab must not be able to drive it.
2. The secret is never sent to the browser and never accepted from it.
3. The server acts as one user, chosen the same way as for the command-line
   tool. To run the app as a simulated user, set `NNTP2_ME_DIR` and
   `NNTP2_FRIENDS_DIR`, and set `PORT` so several users can run side by
   side.
4. The front end imports the format code (`src/keys.ts`, `src/profile.ts`
   and the rest) only for display and checks. Anything that touches files or
   git goes through the server.

What to build next is in [plans/](plans/): stubs in `plans/todo/`,
implementable plans in `plans/ready/`, finished work in `plans/done/`.

## Development

Tool versions are pinned in `mise.toml` and managed by [mise](https://mise.jdx.dev/).

```
mise install         # installs the pinned Node
npm install
npm run check        # type check, then tests
```

Node runs the TypeScript directly, so there is no build step. `tsc` only
checks types. Tests use Node's built-in test runner.

Read the [skill](.claude/skills/README.md) for a subject before changing code
in it.

### Simulating several users

To try nntp2 with more than one user on one machine, give each simulated
user a workspace of their own outside this repository, and point the tool at
it with environment variables:

```
~/work/nntp2-sim/
  brianKantor/
    me/                     a clone of brianKantor-nntp2, with its own identity.key
    my-friends/             what brianKantor follows
  philLapsley/
    me/
    my-friends/
```

```
cd ~/work/nntp2
NNTP2_ME_DIR=~/work/nntp2-sim/brianKantor/me \
NNTP2_FRIENDS_DIR=~/work/nntp2-sim/brianKantor/my-friends \
  node src/cli.ts profile
```

1. Each simulated user is a separate identity with a separate content
   repository, so the tool cannot tell them from real users.
2. Your own `my-friends/` holds read-only clones of the simulated users,
   the same as for any friend. Do not write in them: act as a simulated
   user only through their own `me/`.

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
