# nntp2

A platform for creating and sharing content, with no server to trust. Content
and responses are static files, signed by their authors, published to GitHub
at first and to any static host later.

Status: the file format is implemented and tested. The command-line tool has
`init`, `keygen`, `profile`, `connect` and `publish`, and the local app
(`npm start`) sets up your identity, publishes it, adds connections and pulls
from them. The rest of the tool and the reader are not
written yet.

| Document                                 | What it covers                              |
|------------------------------------------|---------------------------------------------|
| This README                              | What nntp2 is, how it is arranged, how to work on it |
| [docs/walkthrough.md](docs/walkthrough.md) | What people can do in the app, as scenarios between several users |
| [docs/format.md](docs/format.md)         | The file format: what is in a content repository |
| [.claude/skills/](.claude/skills/README.md) | Guidelines for changing the code, for coding agents and for people |
| [plans/](plans/)                         | Work not done yet: stubs in `todo/`, plans in `ready/`, finished work in `done/` |

## The idea

1. A **user** is a key pair, known by their **public key**. A **handle** is
   what a user calls themselves. It proves nothing.
2. A user's **content** is everything they publish: posts, responses,
   reactions, and their profile with its connections. It all lives in that
   user's own content repository, and all of it is signed by the user.
3. A user may change their content repository in any way, at any time,
   including taking it off the internet. Each edit to an item is a new
   **version**.
4. Publishing is permanent. You can change or remove your own copy, but you
   do not control what other people do with what you already made public.
5. A **response** is content that refers to other content. So is a reaction.
6. A **reference** is a public key, a content id, and optionally a version.
7. A **connection** is a line in your profile that says you pull content
   from a public key, and where it is published. Each connection has a
   **type**. The first type is `pull`: you added them, and they did nothing.
   You may give a connection an **alias**, a name of your own for them.
8. The **reader** does the joining: it pulls content from your connections
   and works out which items respond to which.

Anyone can check that an item was written by its author, using only the
files. The host stores and serves files and is trusted for nothing else.

## How it is arranged

### Code and content

There are two kinds of repository, and they are kept apart.

1. This repository is code: the authoring tools and the reader. It holds
   nothing about any particular person. Most users never change it.
2. A content repository holds one person's identity and content: their key
   file, profile, connections and items. By convention it is named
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
    <your public key>/...
  connections/
    philLapsley/            a copy of philLapsley-nntp2
    brianKantor/            a copy of brianKantor-nntp2
```

1. `me/` and the directories in `connections/` are ordinary git clones, each
   with its own history. This repository ignores everything inside them, so
   content changes never show up as code changes.
2. `me/` is not in this repository at all. It exists once you clone your
   content repository there. `connections/` is kept in place by a
   `.gitkeep`.
3. `connections/` holds a copy of each connection in your profile, and
   nothing else. It is derived from your profile, and can be deleted and
   pulled again. Each copy is in a directory named by the connection's
   alias, else its handle, else the start of its public key. Anything else
   in `connections/` is stray: the tools read nothing from it, `connect`
   replaces it when it needs the name, and `pull` deletes it. Keep nothing
   of your own there, and point `connections.dir` only at a directory
   that holds nothing else.
4. `me/identity.key` is your private key. It stays with your content
   repository because it is part of your identity, but it must never be
   committed: the repository is public. Its `.gitignore` lists the key file,
   and `publish` refuses if git is not ignoring it or is tracking it.

### Trust

There are three separate questions, and they have different answers.

1. **Did this key write this?** The signature answers it. No trust is needed.
2. **Is this the key I meant to connect to?** Only you can answer it. You
   get someone's location or public key from them directly, once. Your
   connection records the public key, and the tool warns you if that
   location ever shows a different one.
3. **Do I want to see what this key writes?** Your connections answer it.
   You can read any public repository, but by default the reader shows
   content from your connections and from their connections, and hides
   strangers.

A connection is public: anyone who reads your profile sees whom you pull
from. Two users who each have a connection to the other are connected both
ways, which the reader checks by reading both profiles.

Names come from connections, never from what a stranger claims. The reader
shows a connection by your alias for them, else by the handle your
connection recorded. It shows a connection of a connection as "alice calls
this key bob". A stranger who takes someone's handle appears in nobody's
connections, so the reader has no name to show for them.

### The reader

The reader works from your own tree and your connections' trees. It
verifies the items it shows and builds threads by matching `ref` headers
against the keys it has seen. A response shows up for a reader only if
that reader pulls from the responder. Reactions are counted from the
reactions in those trees, each person once for each emoji. The count is
worked out when the feed is built and is stored nowhere.

Content can be missing at any time. The reader shows a placeholder for what
is missing and keeps everything else. The cases are listed under "What a
reader must tolerate" in the [format](docs/format.md).

The reader shows each connection's content as it stands in the newest copy
it has pulled, so edits and removals take effect on the next pull. If a
connection's repository cannot be reached, it keeps showing the last copy
and says when that was pulled. Other readers may choose differently.

## Implementation plan

TypeScript throughout, on current Node, so that the command-line tool and
the browser reader share one implementation of the format.

```
src/keys.ts      identities, signing and verifying (WebCrypto)
src/signed.ts    the signed file layout shared by items and profiles
src/item.ts      items
src/profile.ts   profiles and connections
src/connectionline.ts a connection line as text to copy, paste and edit
src/ref.ts       references
src/config.ts    configuration (command-line tool only)
src/git.ts       git: is the key file ignored, commit, push, clone, fetch (Node only)
src/store.ts     cloning me/, the key file, your status, your profile, new items, edits, removals, reactions, publishing (Node only; index.json not written)
src/tree.ts      reads and verifies one user's tree, or yours and your connections' (Node only)
src/feed.ts      builds the feed from verified items: threads, placeholders, reactions, names
src/connections.ts copies of your connections: connect, disconnect, list, clone, fetch, verify (Node only)
src/views.ts     shapes of what the tool reports, shared with app/web
src/cli.ts       the nntp2 command
app/server.ts    the local app's server: API and front end on one port
app/api.ts       the local app's JSON API
app/web/         the local app's React front end
web/             static reader: verifies items, shows threads     (not written)
scripts/worktree.sh  makes a worktree for a branch, set up to act as a user
test/
```

The format code (`keys`, `signed`, `item`, `profile`, `connectionline`, `ref`) and `feed`
run in Node and in a browser.

Commands. Run them with `node src/cli.ts <command>`. All of them are
written.

```
nntp2 keygen                                  create an identity
nntp2 profile [--handle <h>] [--bio <text>]   show your profile, or change and sign it
nntp2 init <git-url>                          clone your content repository into me/
nntp2 connect <location> [--alias <a>] [--key <public key>]
                                              add a pull connection and copy their repository
nntp2 disconnect <name>                       remove a connection and its copy
nntp2 pull                                    fetch every connection, resetting each copy to theirs
nntp2 post [--title <t>] [-m <text>]          prints <public key>/<contentid>/1
nntp2 edit <content> [--title <t>] [-m <text>]  signs the next version
nntp2 remove <content>[/<version>]            deletes content, or one version
nntp2 reply <ref> [-m <text>]                 respond to an item
nntp2 react [--remove] <ref> <emoji>          add a reaction, or take yours back
nntp2 verify                                  check every file in your tree and every copy
nntp2 publish [--yes]                         verify, commit and push me/
```

1. `init` clones your content repository into `me/`, then adds the key file
   to its `.gitignore` if git does not already ignore it. Create the
   repository on GitHub first, with nothing in it. `init` refuses a
   repository whose commits hold anything but `.gitignore` and one
   `<public key>/` tree, so pasting the URL of some other repository fails
   and leaves nothing behind. It also refuses when `me/` already holds
   anything but a clone of the same URL, and running it again with the same
   URL is safe. It does not commit the `.gitignore` change.
2. `keygen` makes the key file. It never overwrites one. Before it writes
   the key, it adds the key file to the content repository's `.gitignore`
   if git does not already ignore it, then checks that git ignores it.
3. `profile` with no options prints your profile. With options it writes
   `<public key>/profile.txt` again with a new `updated` time, keeping the
   connections, the bio and any headers it does not know. It does not commit or
   push: run `publish` for that.
4. `publish` checks that git ignores the key file and does not track it,
   then verifies every file in `<public key>/` and refuses if any has a
   problem. It commits `<public key>/` and `.gitignore`, and nothing else in
   `me/`, then pushes to `origin`. The commit is by your handle, with the
   address `<public key>@nntp2.invalid`, so your own git name and email are
   never published. It shows each file, what it is and whether it is new,
   changed or removed, and a warning that publishing is
   permanent, and asks before it does anything; `--yes` skips the question.
   A push that fails leaves the commit, and the next `publish` pushes it. It
   never pulls, merges or forces. It does not write `index.json` yet.
5. `connect` copies the repository at `<location>` into `connections/`,
   reads the one profile in it, and adds a `connection` line for that
   public key to your profile, with the handle it found and your alias if
   you gave one. It refuses a repository with no profile or with more than
   one, your own repository, a public key you already have a connection
   to, a `--key` that does not match, and a name that another connection
   already uses: pass `--alias` then. It prints the public key
   for you to check against the one they gave you. It does not publish.
6. `post` signs a new `text/markdown` item with the text after `-m`, or
   with standard input when there is no `-m`, and an optional title. It
   writes it to `<public key>/<contentid>/1.txt` and never over a file
   that is there. It refuses an empty post, and needs a profile first. It
   prints the key. It does not publish.
7. `reply` works as `post` does, with one `ref` header for `<ref>` and no
   title. `<ref>` is `<public key>/<contentid>`, or with `/<version>` for
   one version. The item it names does not have to be on this machine.
8. `react` signs a reaction, an item whose body is one emoji, as
   "Reactions" in the [format](docs/format.md) defines it. If you already
   have that emoji on that content, in any version, it writes nothing.
   `react --remove` deletes every reaction of yours with that emoji on that
   content, from your own tree, and says that copies may remain. Neither
   publishes.
9. `edit` signs the next version of your own content. `<content>` is a
   content id, or a reference with your public key. It keeps the earlier
   versions, the `type` and every `ref`, and the title unless you give
   `--title`; `--title ""` removes it. The text comes from `-m` or standard
   input. A reaction cannot be edited. It says that anyone who fetched an
   earlier version may keep it.
10. `remove` deletes every version of your own content, or only the one
    version given, from your tree, and says that copies may remain.
11. `disconnect` takes a connection's line out of your profile and deletes
    its copy. `<name>` is its public key or the name of its copy. It says
    that the line was public while it was there.
12. `pull` does what "Fetch all" does: it copies each connection that has
    no copy and fetches the rest, then lists them with their warnings. Each
    copy is reset to what the connection publishes now, so a connection
    who rewrote their history is shown as they are now. It deletes anything
    in `connections/` that is not a copy of a connection. A connection it cannot reach is a warning,
    and `pull` still succeeds.
13. `verify` checks every file in your tree and in each connection's copy,
    without fetching, and lists each one that fails and why. It exits 1 if
    any file fails or anything would stop a publish.

### The local app

The local app is a GUI for everything the command-line tool does. It is how
we try out each feature as it is built. It runs on your own machine, acts as
the user whose content repository is at `me.dir`, and does all its work
through `src/store.ts` and `src/git.ts`, the same code as the commands.

```
cd nntp2
npm install
npm start                   opens http://localhost:4000
```

`npm start` runs one Node process. It serves the JSON API under `/api/` and
the React front end, built by Vite, with live reload while you edit.

When it opens, the app works out who you are and shows the first step that
is not done yet:

1. **No content repository.** `me/` is missing or is not a git repository.
   The app says to create a `<handle>-nntp2` repository on GitHub and paste
   its git URL. "Clone" runs the same code as `nntp2 init`. The app also
   shows the `git clone` command, with "Check again", for a user who would
   rather clone by hand.
2. **No key.** `me/` exists but `identity.key` does not. The app offers two
   ways forward. "Create a new identity" runs the same code as
   `nntp2 keygen`. "I already have a key" says to copy your backed-up key
   file to `me/identity.key` and press "Check again". The secret never
   passes through the browser.
3. **No profile.** The app shows your public key and asks for a handle and an
   optional bio, then signs and writes the profile.
4. **Ready.** The app shows your profile, the feed and your connections,
   and a bar that lists what is not published: each file, what it is, and
   whether it is new, changed or removed. Under your name is
   the `connection` line for you, exactly as it will stand in the profile of
   someone who adds you, and a button that copies it. They paste it into
   "Add connection". It works once your profile is published. "Publish" shows
   the warning, and publishes only when you confirm.

The feed:

1. A box at the top takes an optional title and the text. "Post" runs the
   same code as `nntp2 post`, and the publish bar then shows the post as
   not published.
2. The feed shows the posts in your tree and in each connection's copy as
   threads, newest first by the time their authors claim. Each content
   shows its latest version, with "edited" when that is not the first.
   Replies sit under what they reply to, oldest first, indented up to four
   levels. A reply to a version other than the one shown says so.
3. When a reply or a reaction refers to content that is not here, a
   placeholder stands where it would be, says whose it is, and keeps the
   responses under it. It is ordered by its earliest response.
4. Under every item and placeholder are its reactions, each an emoji and a
   count, with yours marked. Pressing one adds or takes back yours. "+"
   offers 👍 ❤️ 😂 🎉 😮 😢, and "Reply" opens a box in place. These run the
   same code as `nntp2 reply` and `nntp2 react`, and the publish bar then
   shows there is something to publish. Taking a reaction back says that
   copies may remain.
5. Your own posts and replies have "Edit", which opens the text, and for a
   post the title, in place, and "Remove", which asks first and removes
   every version. They run the same code as `nntp2 edit` and
   `nntp2 remove`. A removed post's replies stay, under a placeholder.
6. Each item shows the author's name by the rules under "Trust", or the
   start of their public key when you have no name for them. Markdown is
   shown as plain text, with its line breaks.
7. The server reads the trees from disk for every request, with no cache.
   The feed reads them again after "Fetch all".

Pulling from your connections:

1. "Add connection" takes the `connection` line they sent you. It also has
   boxes for the location, the alias and their public key. Changing the
   line changes the boxes, and changing a box changes the line. The alias
   and the key are optional. It runs the same code as `nntp2 connect`. It then shows
   the new connection's public key in full, to check against the one they
   gave you, and says the connection is public once published.
2. For each connection in your profile, "Fetch all" copies their
   repository into `connections/` if there is no copy, and fetches it and
   resets it to theirs if there is, as `nntp2 pull` does.
3. For each connection the app shows their verified profile, when the copy
   was last fetched, and a warning if the profile is missing, fails
   verification, or is signed by a different public key than your
   connection names, or if any file in their tree fails verification.
4. "Disconnect" asks first, then runs the same code as `nntp2 disconnect`.
   It says the line was public while it was there.
5. Anything else in `connections/` is listed by name under "Not in your
   profile". The app reads nothing from it, and "Fetch all" deletes it.
6. A connection whose repository cannot be reached keeps showing the last
   copy, with the time it was fetched. See "The reader".

Rules for the app:

1. The server listens on `127.0.0.1` only, and refuses requests whose `Host`
   or `Origin` is not that address or `localhost`. A web page you visit in
   another tab must not be able to drive it.
2. The secret is never sent to the browser and never accepted from it.
3. The server acts as one user, chosen the same way as for the command-line
   tool. To run the app as a simulated user, set `NNTP2_ME_DIR` and
   `NNTP2_CONNECTIONS_DIR`, and set `PORT` so several users can run side by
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

### Branches and worktrees

Every change reaches `main` through a pull request from a branch of its own.
To work on several branches at once, give each one a worktree:

```
cd nntp2
scripts/worktree.sh connect
scripts/worktree.sh profile-bio ../nntp2-sim/brianKantor
```

1. The first worktree acts as you; the second acts as the simulated user
   brianKantor.
2. Each worktree goes in `../nntp2-worktrees/<branch>`, on a new branch from
   `origin/main`.
3. A worktree has no `me/` or `connections/` of its own. Its
   `config/local.json` points at the user's, so the key file stays where it
   is and is never copied or linked.

The [branches-and-worktrees](.claude/skills/branches-and-worktrees/SKILL.md)
skill has the rules.

### Simulating several users

To try nntp2 with more than one user on one machine, give each simulated
user a workspace of their own beside this repository, and point the tool at
it with environment variables. Relative paths start at the root of this
repository, so `../nntp2-sim` works from any directory:

```
nntp2-sim/                  beside your checkout of nntp2
  brianKantor/
    me/                     a clone of brianKantor-nntp2, with its own identity.key
    connections/            copies of brianKantor's connections
  philLapsley/
    me/
    connections/
```

```
cd nntp2
NNTP2_ME_DIR=../nntp2-sim/brianKantor/me \
NNTP2_CONNECTIONS_DIR=../nntp2-sim/brianKantor/connections \
  node src/cli.ts profile
```

`npm run sim` runs the local app for you and for every simulated user at
once, each on its own port, with each line of output marked with whose
server it came from. It opens each page in your browser once its server
answers; `--no-open` skips that. Ctrl-C stops them all.

```
npm run sim                          you on 4000, then each user in nntp2-sim/ in name order
npm run sim -- philLapsley me        only those named; "me" is you
PORT=4100 npm run sim                start at 4100, such as in a worktree
npm run sim -- --no-open             start the servers without opening pages
```

A simulated user's port is set by their place in `nntp2-sim/`, so it is the
same whether or not the others are running. Started with no names, it skips
a simulated user whose public key it is already running, such as a copy of
your own identity; name the user to run them anyway. It refuses to start if
any of its ports is in use. The script finds `nntp2-sim/`
beside the main checkout, so it works the same from a worktree.

1. Each simulated user is a separate identity with a separate content
   repository, so the tool cannot tell them from real users.
2. When you connect to a simulated user, your own `connections/` holds a
   read-only copy of them, as for any connection. Do not write in it. Act
   as a simulated user only through their own `me/`.

### Configuration

Configuration uses the [`config`](https://www.npmjs.com/package/config)
module and lives in `config/`. Relative paths start at the root of this
repository, wherever the tool is run from. The key file is the exception: a
relative path starts at `me.dir`, so the key stays with your content
repository. A leading `~` means your home directory.

| Setting            | Default        | Environment variable |
|--------------------|----------------|----------------------|
| `me.dir`           | `me`           | `NNTP2_ME_DIR`       |
| `connections.dir`  | `connections`  | `NNTP2_CONNECTIONS_DIR` |
| `identity.keyFile` | `identity.key` | `NNTP2_KEY_FILE`     |

To change a setting on your machine, create `config/local.json` with just the
values that differ. Git ignores it.

Only the command-line tool reads configuration, through `src/config.ts`. The
rest of the code takes paths as arguments, so it can also run in a browser.

## Open questions

Questions about the file format are at the end of [docs/format.md](docs/format.md).
These are about the tools.

1. **Two connections with the same name.** You can give an alias to tell
   your own connections apart. Two connections of connections can still
   share a name, and the reader has to show them apart.
2. **Keys in the browser.** Writing from a web page means holding a private
   key in the browser and a token that can push to GitHub.
