# nntp2 post

## Goal

A user can write a post and read posts. `nntp2 post`, or the box at the
top of the local app's feed, signs a new item into the user's tree. The
feed shows the user's own posts and the posts in every connection's copy,
newest first.

Build this after [connect](connect.md). It uses `src/tree.ts` from
[publish](publish.md).

## Design

Items are defined under "Items" in the [format](../../format.md).
What the reader shows, and what it must tolerate, are under "The reader"
in the [README](../../../README.md) and "Reading other people's content" in
the [content skill](../../../.claude/skills/content/SKILL.md).

### Writing a post

```
nntp2 post [--title <t>] [-m <text>]
```

1. The body is the text after `-m`. Without `-m`, it is read from
   standard input, so a long post can be piped in. An empty body is a
   usage error.
2. The title is optional. The type is `text/markdown`.
3. The user must have a profile, so that readers have a name to show.
4. The item is written to `<public key>/<contentid>/1.txt`, and never
   over a file that is already there.
5. The command prints the key, `<public key>/<contentid>/1`, and says to
   run `nntp2 publish` to publish it.

### Reading the trees

`src/tree.ts` gets a second function. It reads the user's own tree and
each connection's tree, and returns every item that verifies:

```ts
readTrees(meDir, publicKey, connectionsDir, connections): Promise<Item[]>
```

1. A connection's items come from `<connections dir>/<dirName>/<their
   public key>/` only. Another tree in the same copy is not theirs to
   publish, and is not read.
2. A connection with no copy, or one that shares a directory name with an
   earlier connection, adds nothing. Strays are never read.
3. Problems are dropped without a word. A file that fails verification is
   treated as missing.

### Building the feed

The feed is built by a new file with no Node code, `src/feed.ts`, so the
browser reader can use it later:

```ts
buildFeed(items: readonly Item[], me: string, names: ReadonlyMap<string, string>): Feed
```

`src/views.ts` gets:

```ts
interface ItemView {
  key: string;        // <public key>/<contentid>/<version>
  author: string;     // public key
  name?: string;      // what you call the author
  mine: boolean;
  created: string;    // of the earliest version you have
  edited: boolean;    // the version shown is not 1
  type: string;
  title?: string;
  text?: string;      // the body, when it can be shown as text
}

interface Feed {
  posts: readonly ItemView[];
}
```

1. For each author and content id, show the highest version there is.
2. In this plan a post is an item with no `ref`. Items with a `ref` are
   left out until [reply](reply.md).
3. Posts are ordered by `created`, newest first. `created` is the
   author's claim, and the feed takes it as given.
4. `name` is the user's own handle for their own items. For a connection
   it is the alias, else the handle recorded in the `connection` line.
   It is never the handle a stranger's profile claims. See "Trust" in the
   README.
5. `text` is set when the type is `text/markdown` or `text/plain` and the
   body is valid UTF-8. Otherwise the app says it cannot show that type.
6. Markdown is shown as plain text, with its line breaks kept. No
   renderer means no new dependency and no HTML from other people. Add a
   stub, `docs/plans/todo/render-markdown.md`, when this plan is finished.

### No cache

The server reads the trees from disk for every request to the feed. That
keeps the rule that a reload always shows the truth on disk, and it is
fast for thousands of items. Add a stub, `docs/plans/todo/feed-index.md`, when
this plan is finished: an index that can be deleted and rebuilt, for when
reading everything gets slow.

### In the app

The "Ready" screen gets a "Feed" section above "Connections":

1. A box with an optional title, the text, and a "Post" button. After
   posting, the feed shows the new post, and the publish bar shows that
   it is not published.
2. Each post shows the author's name, or the start of their public key
   when there is no name, then the time, the title and the text. An
   edited post says "edited".
3. The feed reloads after "Fetch all".

## Steps

1. `src/store.ts`: `writeOwnItem(meDir, identity, item)`, which returns
   the `ItemKey`.
2. `src/tree.ts`: `readTrees`.
3. `src/feed.ts` and the types in `src/views.ts`.
4. `src/cli.ts`: `post`. Add it to `USAGE`.
5. `app/api.ts`: `GET /api/feed` returns `Feed`, from disk only.
   `POST /api/posts` with `{ "title"?, "text" }` writes the item and
   returns the new `Feed`. An empty text is a 400.
6. `app/web/Feed.tsx`: the box and the list. Export the types through
   `app/types.ts`.

## Tests

1. `test/feed.test.ts`, on items made in memory:
   1. Posts come out newest first.
   2. Of two versions, only the higher shows, and it is marked edited.
   3. An item with a `ref` is not a post.
   4. Names follow rule 4, and an author with no name has none.
   5. A body that is not UTF-8, or a type that is not text, has no `text`.
2. `test/tree.test.ts`:
   1. `readTrees` returns the user's items and a connection's items.
   2. A tampered item in a connection's copy is left out, and the rest
      still come back.
   3. A second tree inside a connection's copy is not read.
   4. A stray, and a connection with no copy, add nothing.
3. `test/cli.test.ts`: `post` prints a key, and the file at that key
   verifies with the title and body given. A body from standard input
   works. An empty body exits 2. With no profile it exits 1.
4. `test/server.test.ts`: `POST /api/posts` returns a feed whose first
   post is the new one and is `mine`. After fetching a connection who has
   published a post, `GET /api/feed` shows both.

## Docs and skills

1. README: `src/tree.ts` and `src/feed.ts` in the file list, the `post`
   line in the command list, the sentence that says which commands are
   written, and "The local app".
2. The commands skill: `src/store.ts` writes items, and `src/tree.ts`
   reads the trees.
3. The app skill, under "The front end": the feed shows names by the
   rules for trust, and shows other people's text only as text.
4. The content skill needs no change.

## Done when

1. As brianKantor, write a post in the app and publish it. As
   philLapsley, connected to brianKantor, press "Fetch all": the post
   shows in the feed under the name brianKantor.
2. `npm run check` passes.

## Result

`nntp2 post` and the app's feed are built as planned.

1. `src/store.ts`: `writeOwnItem` signs an item and writes it with the `wx`
   flag, so it never writes over a file. It refuses when there is no
   profile, so the CLI and the API share the check.
2. `src/tree.ts`: `readTrees` reads your tree and each connection's own
   tree in its copy, skipping a second claim on the same folder.
3. `src/feed.ts`: `buildFeed`, and `feedNames`, which makes the names map
   from your profile by rule 4. `ItemView` and `Feed` are in
   `src/views.ts`.
4. `src/cli.ts`: `post`. A title with a line break is a usage error, and an
   empty title counts as none. With no `-m` and a terminal, it says to end
   the text with Ctrl-D.
5. `app/api.ts`: `GET /api/feed` and `POST /api/posts`. `app/web/Feed.tsx`
   holds the box and the list, and `app/web/App.tsx` puts it above
   "Connections".
6. Tests: `test/feed.test.ts` (new), and new cases in `test/tree.test.ts`,
   `test/cli.test.ts` and `test/server.test.ts`.
7. Docs: the README's file list, command list and "The local app"; the
   commands and app skills.

Differences from the plan:

1. `dirName` moved from `src/connections.ts` to `src/profile.ts`, and
   `src/connections.ts` exports it from there. `readTrees` needs it, and
   importing it from `src/connections.ts` would have made a cycle through
   `src/store.ts` back to `src/tree.ts`.
2. The feed also reads the trees again when the profile changes, such as
   after "Add connection", which makes a copy and adds a name. The plan
   named only "Fetch all".
3. "Done when" step 1 was run against local bare repositories standing in
   for brianKantor's and philLapsley's GitHub repositories, through the
   real CLI and a running app server. It was not run against the simulated
   users' GitHub repositories, because publishing there is permanent.

Left for later: `docs/plans/todo/render-markdown.md` and
`docs/plans/todo/feed-index.md`.
