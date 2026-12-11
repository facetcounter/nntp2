# nntp2 reply and react

## Goal

A user can respond to anything in the feed, their own or a connection's.
They can write a reply, and they can add or take back an emoji reaction.
The feed shows each post as a thread, with its replies under it and its
reactions counted beside it.

Replies and reactions are one plan because both are items with a `ref`,
and both need the feed to become threads.

Build this after [post](../done/post.md).

## Design

Responses are under "References and responses" in the
[format](../../docs/format.md). "What content is" in the
[content skill](../../.claude/skills/content/SKILL.md) says a response
lives in the responder's own tree. Nothing is ever written into the tree
of the item's author.

### The format change: reactions

This plan settles open question 1 in the format. Add a "Reactions"
section to `docs/format.md` after "References and responses", and remove
the open question, in the same commit as the code.

A reaction is an item with:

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

This adds a `type` value and nothing else, so every file that was valid
before is still valid. See "Changing the format".

### Writing

```
nntp2 reply <ref> -m <text>
nntp2 react <ref> <emoji>
nntp2 react --remove <ref> <emoji>
```

1. `reply` works as `post` does, with one `ref` header and no title. The
   body may also come from standard input.
2. `<ref>` is either form of reference. The app always sends the versioned
   form, for the version the user was looking at.
3. The item referred to does not have to be on this machine. A user may
   respond to something a connection of a connection wrote.
4. `react` writes a reaction item. If the user already has that emoji on
   that content, it writes nothing and succeeds.
5. `react --remove` deletes every item in the user's tree that is that
   emoji on that content. It says: "Removed from your repository. If you
   had published it, copies may remain." This is the only removal built
   here. Removing posts and replies stays with
   `plans/todo/edit-and-remove.md`.
6. Check the emoji with `Intl.Segmenter`, which Node and browsers both
   have. The check lives in `src/item.ts`, with the type's name, so
   writers and readers share it.

### Threads

`buildFeed` in `src/feed.ts` now returns threads. In `src/views.ts`:

```ts
interface ThreadView {
  item?: ItemView;                     // absent when the item is missing
  missing?: { ref: string; name?: string };
  replies: readonly ThreadView[];      // oldest first
  reactions: readonly ReactionView[];
}

interface ReactionView {
  emoji: string;
  count: number;
  mine: boolean;
  names: readonly string[];            // who, by what you call them
}

interface Feed {
  threads: readonly ThreadView[];      // replaces posts
}
```

1. An item with no `ref` starts a thread. Threads are ordered by the
   first item's `created`, newest first.
2. A reply sits under the content its first `ref` names. Later `ref`
   headers are ignored for now.
3. When a reply or a reaction refers to content that is not here, the
   feed shows a placeholder where that content would be, and keeps the
   response under it. The placeholder starts a thread of its own, ordered
   by its earliest response. It says whose item is missing, by name if
   the reader has one, else by the start of the public key.
4. When a reply's `ref` names a version other than the one shown, the
   reply says "to an earlier version". This is case 3 under "What a
   reader must tolerate".
5. Two items can refer to each other. An item already above itself in a
   thread is not nested again.
6. Reactions are grouped by emoji and ordered by count. Someone with no
   name counts and is not in `names`.

### In the app

Under every item in a thread, and under placeholders:

1. Its reactions, each as the emoji and a count. The user's own are
   marked. Pressing one adds or takes back the user's reaction.
2. A button that offers six emoji to add: 👍 ❤️ 😂 🎉 😮 😢. The format
   allows any emoji, and the app shows whatever others have used.
3. "Reply", which opens a text box in place.
4. Replies indented under the item. Stop indenting further after four
   levels.

After any of these the publish bar shows there is something to publish.
After taking back a reaction the app shows the message from "Writing" 5.

## Steps

1. `docs/format.md`: the "Reactions" section, and the open question
   removed.
2. `src/item.ts`: `REACTION_TYPE` and `isEmoji`. `readItem` rejects a
   reaction that breaks the rules.
3. `src/store.ts`: `removeOwnItem(meDir, publicKey, id)`, which deletes
   one content id's directory inside the user's tree and nothing outside
   it.
4. `src/store.ts`: `react(meDir, identity, ref, emoji)` and
   `unreact(meDir, identity, ref, emoji)`, which read the user's tree
   with `readTree` to find what is already there.
5. `src/feed.ts` and `src/views.ts`: threads, placeholders and reactions.
6. `src/cli.ts`: `reply` and `react`. Add them to `USAGE`.
7. `app/api.ts`: `POST /api/replies` with `{ "ref", "text" }`,
   `POST /api/reactions` and `POST /api/reactions/remove` with
   `{ "ref", "emoji" }`. Each returns the new `Feed`. A bad `ref`, an
   empty text or a body that is not one emoji is a 400.
8. `app/web/Feed.tsx`: threads, reactions and the reply box.

## Tests

1. `test/signing.test.ts`: a reaction round-trips. `readItem` rejects a
   reaction with no `ref`, two `ref` headers, a title, two emoji, a word,
   or an empty body. A file that was valid before this change still is.
2. `test/feed.test.ts`:
   1. A reply sits under its post, and a reply to a reply under that.
   2. A reply and a reaction to content that is not here both show under
      a placeholder, and the rest of the feed is unchanged.
   3. A reply to version 1 of a post now at version 2 sits under it and
      is marked as to an earlier version.
   4. Two items that refer to each other do not loop.
   5. Three people with the same emoji count 3. The same person twice
      counts 1. `mine` is set for the user's own.
   6. A reaction never shows as a reply.
3. `test/cli.test.ts`: `reply` writes an item whose `ref` is the one
   given. `react` twice leaves one item. `react --remove` leaves none and
   says copies may remain. A bad `ref` and a body of two emoji exit 2.
4. `test/server.test.ts`: reply to a connection's post, then react to it,
   and the returned `Feed` shows both under that post. Removing the
   reaction returns a feed without it. Nothing under the connections
   directory changes in any of these.

## Docs and skills

1. `docs/format.md`, as above. Add `application/x-nntp2-reaction` beside
   `type` in the headers table.
2. README: "The reader", "The local app", the `reply` and `react` lines
   in the command list, and the sentence that says which commands are
   written.
3. The content skill, under "What content is": name the reaction type,
   and say a reader counts and never stores.
4. The commands skill: `react --remove` is the only command that deletes
   content, and what it must say.
5. The app skill, under "The front end": placeholders for missing items.

## Done when

1. As philLapsley, reply to brianKantor's post, add 👍, and publish. As
   brianKantor, connected to philLapsley, press "Fetch all": the reply
   and the 👍 show under the post.
2. As philLapsley, take the 👍 back and publish. After brianKantor
   fetches, it is gone.
3. `npm run check` passes.

## Result

`nntp2 reply`, `nntp2 react` and the app's threaded feed are built as
planned.

1. `docs/format.md`: "Reactions", after "References and responses", and
   the reaction type beside `type` in the headers table. The open question
   is gone and the rest are renumbered.
2. `src/item.ts`: `REACTION_TYPE`, `isEmoji`, `isReaction` and
   `reactionEmoji`. `readItem` rejects a reaction that breaks the rules,
   and `writeItem` refuses to sign one.
3. `src/store.ts`: `removeOwnItem`, `react`, `unreact`, and `REMOVED`, the
   message after a removal.
4. `src/feed.ts` and `src/views.ts`: `buildFeed` returns `threads`, with
   `ThreadView`, `ReactionView` and `MissingView`.
5. `src/cli.ts`: `reply` and `react`. `post` and `reply` share the code
   that reads the text.
6. `app/api.ts`: `POST /api/replies`, `POST /api/reactions` and
   `POST /api/reactions/remove`. `app/web/Feed.tsx` shows threads,
   reactions, the emoji to add and the reply box, and `app/web/App.tsx`
   passes `onSaved` in place of `onPosted`.
7. Tests: new cases in `test/signing.test.ts`, `test/feed.test.ts`,
   `test/cli.test.ts` and `test/server.test.ts`.
8. Docs: the README's file list, "The reader", the command list and notes,
   and the feed under "The local app"; the content, commands and app
   skills.

Differences from the plan:

1. `ThreadView` has `toVersion`, the version a reply's `ref` names, set
   only when it differs from the version shown. The app says "to an
   earlier version" when it is lower, and "to version N" when it is
   higher, which happens when the reader has not fetched that version yet.
2. `MissingView` also has `author`, the public key, so the app can show
   the start of it when there is no name.
3. A reaction is not shown as a node of a thread, so a reply or reaction
   whose `ref` names a reaction shows under a placeholder. The app offers
   neither, so only another tool could write one.
4. `react` when the user already has that emoji, and `react --remove` when
   they have none, both succeed and say that nothing changed.
5. The front end keeps its own copy of the removal message. It cannot
   import `REMOVED` from `src/store.ts`, which uses Node modules.
6. "Done when" was run against local bare repositories standing in for
   brianKantor's and philLapsley's GitHub repositories, through the real
   CLI and brianKantor's running app server, using the API for "Fetch
   all" and the feed. It was not run against the simulated users' GitHub
   repositories, because publishing there is permanent. The front end was
   not clicked through in a browser.

Left for later: `plans/todo/multiple-refs.md`.
