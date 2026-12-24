# Ghosts in threads

## Goal

When a connection answers someone you do not follow, under a post that you
have, you see their reply in its thread. A ghost stands where the missing reply
would be, and one press looks for it.

## Design

[Ghosts](../done/ghosts.md) hides a thread whose top is missing and was written
by a ghost. That also hides this: Phil posts, Brian replies, and Phil answers
Brian. facetcounter-test follows only Phil. They see the post, and nothing that
says a conversation went on under it. Phil's answer names only Brian's reply, so
no reader can tell which thread it belongs to.

So a reply says which thread it is in, in a header of its own.

### The `thread` header

| Header   | Count | What it is                                                     |
|----------|-------|----------------------------------------------------------------|
| `thread` | 0–1   | The post that started the thread: `<public key>/<contentid>`.  |

1. It has no version. A thread belongs to the post, whichever version.
2. It is not a `ref`, and does not change what a reply answers. The `ref` says
   that. A plan for several `ref`s, dropped since, was about something else.
3. It is an optional header, so `nntp2` stays 1 and there is no changeset. A
   reader that does not know it ignores it, and shows the reply as it does now.
4. It is a claim by the reply's author, and is used only while the chain of
   `ref` headers has a gap. Where the chain is whole, the chain decides. Only a
   faulty or dishonest tool makes the two differ.
5. A reader ignores it when it is malformed or there are several, when the item
   has no `ref`, and on a reaction, a message and a private item. None of these
   makes the item invalid.

### Writing it

1. A reply to a post names that post.
2. A reply to a reply copies the `thread` of what it answers. With none to copy,
   it has none. Nothing is worked out for replies made before this.
3. The item answered is looked up where the feed finds it, so it can be one that
   a check or a lookup of ghosts found. When it is not there, there is no header.
4. An edit keeps the header, as it keeps each `ref`.
5. Nothing private has it: not in the file, where it would show which thread a
   private reply is in, and not in the sealed part.

### Where the reply shows

```
phil   Which newsreader do you use?
 └ 👻 A reply by someone you do not follow: brianKantor, as phil follows them   [Look for it]
    └ phil   I tried that one, and it lost my settings.
```

1. A **stand-in** is the placeholder for a missing reply by a ghost, put in the
   thread that the answers to it name.
2. It is used when all of these hold. Otherwise everything is as it is now.
   1. The missing item was written by a ghost.
   2. You or a connection wrote a public reply to it, with a `thread`.
   3. You have the post named there, it starts a thread, it is public, and it is
      yours or a connection's.
   4. Every such reply to the missing item names the same post. If two differ,
      one is wrong, and nothing says which.
3. It stands directly under the post, among the replies, at the time of the
   earliest answer to it. Everything that answers the missing item is under it,
   once, whoever wrote it and with or without the header.
4. There may be more missing replies between it and the post, and nobody can say
   how many. Until a lookup has shown otherwise, a line above it says "Earlier
   replies may be missing".
5. The answer is shown in full, as any reply is. It counts as activity in the
   thread.
6. The ghost is named as everywhere: "brianKantor, as phil follows them", or the
   start of the key. It links to their section of the ghost page.
7. A reaction to a missing reply makes no stand-in. One that is there for a
   reply shows its reactions.
8. Nothing private makes a stand-in, stands under one or is looked for. A private
   answer to a ghost is ghost content, as now.

### Look for it

1. "Look for it" reads the missing reply from its author's repository. If that
   is a reply to another one that is missing, it goes on to that, and so on up
   to the post. The words beside the button say that this may read the
   repositories of several people. The first time, the app says what reading a
   ghost tells their host, as it does for a check.
2. It reads only the files it needs, and keeps no copy. `peek` in `src/git.ts`
   does this already: git fetches the names of the files, and then each file that
   is asked for. A host that cannot do that sends everything, at depth 1. The
   highest version of the item is read, as in the feed. A ghost copy that is
   there is not used, because it may be old.
3. The address comes from a connection's `connection` line for that ghost, and is
   read over HTTPS only, with the settings of `strangerEnv`. With no line for the
   author of the stand-in, there is no button, and it says "None of your
   connections says where they publish."
4. Each file is verified as that item by that key. What is malformed, private, a
   message or a reaction counts as not found.
5. It stops at the first of these, and keeps what it has found:
   1. It reaches an item that you have. The chain is whole.
   2. It reaches an item by you or a connection that is not here. That shows as
      the usual placeholder.
   3. The next one cannot be found, or there is no address for its author. That
      one is the new stand-in, in the same thread.
   4. It comes to an item it has been at, or has read 20.
6. What was found shows in its place, coloured as a ghost's. Phil's answer stays
   under what it answers. If the chain leads to another thread, they all move
   there: the chain decides, not the header.
7. The result is kept in the server's memory until it stops, beside what checks
   found. "Hide ghosts" on the post takes out both.
8. When nothing was found, the stand-in says why: it could not be read, or "It is
   not in their repository. They may have removed it."

### The number by a connection's name

1. It counts ghosts, not answers: how many people this connection answered in the
   last fetch. Three answers to one person are 1. It includes ghosts whose
   stand-in is in the feed.
2. The label says "phil answered 2 people you do not follow in the last fetch".
   This takes back number 1 in the result of [ghosts](../done/ghosts.md), which
   counted answers.
3. Only who wrote the missing item counts. Phil answering a connection of yours,
   further down under a stand-in, is not an answer to a ghost.
4. The ghost leads to the ghost page, as now. What was said shows there when it
   is opened: "Show phil's answers", and "Preview their posts". Answers that are
   in the feed are listed there too.

### The verbs

| Verb | Reads or changes | Input | Result | Command | Route |
|------|------------------|-------|--------|---------|-------|
| `ghost find` | changes what the process remembers | `ref` | `Feed` | `ghost find <ref>` | `POST /api/ghost/find` |

1. `ref` is the missing item. It is refused unless the feed has a stand-in for
   it, so a page cannot make the app read any address it likes.
2. `MissingView` gets `ghost`, for a stand-in: who follows them and as whom,
   whether there is an address, whether earlier replies may be missing, and why
   the last lookup found nothing.
3. `nntp2 feed` prints a stand-in with `👻`. As a command's memory ends with it,
   `ghost find` prints the thread with what it found, as `ghost check` does.

### Left out

1. Placing a missing reply by a connection, which was removed or is not fetched
   yet. The header would allow it, and it stands by itself today.
2. The placeholder in a thread that stays because you wrote in it, when the post
   at its top is a ghost's.
3. A `thread` in `index.json`.

## Steps

1. The header in `docs/format.md`, and in `src/item.ts`: reading it, and writing
   it.
2. `reply create`, and an edit in `src/own/items.ts`. These two steps can be a
   pull request of their own, and should reach people first: only replies made
   with them can be placed.
3. `src/feed.ts` and `src/views.ts`: stand-ins, and what counts as ghost content.
4. The number and its label.
5. `peek` for a stranger, and the lookup in `src/ghosts.ts`.
6. `ghost find`, with its command, its route and `site/verbs.ts`.
7. The app: the stand-in, "Look for it", and where the focus goes after it.
8. The documents and the walkthrough.

## Tests

1. **The header:** it is written and read. A malformed one, two of them, and one
   on a post, a reaction, a message or a private item are ignored, and the item
   is still shown.
2. **Writing:** a reply to a post names it. A reply to a reply copies it, also
   from a ghost's reply that a check found. One to a reply without it has none.
   An edit keeps it. The file of a private reply does not have it, and nor does
   the opened item.
3. **Placing:** Phil's answer to Brian's reply shows under Phil's post, below a
   stand-in. Without the header, or with a post that you do not have, that is a
   ghost's, or that is private, it is hidden as now.
4. Two connections that answer one missing reply share one stand-in. When they
   name different posts, neither is placed.
5. A reaction alone makes no stand-in.
6. With the whole chain there, a `thread` that names another post changes nothing.
7. **A lookup** finds one reply, and a chain through two ghosts. It stops, and
   keeps what it has, at a ghost with no address, a repository that cannot be
   read, a removed reply, a loop and the limit.
8. A found reply that leads to another post takes the answers with it.
9. A lookup reads no file but the items in the chain, and leaves nothing on disk.
   It refuses an address that is not HTTPS, a file signed by another key, and a
   `ref` with no stand-in.
10. "Hide ghosts" brings the stand-in back.
11. **The number:** three answers to one ghost are 1, and answers to two are 2. A
    ghost with a stand-in in the feed counts.
12. **The app:** a screen reader reads "ghost" and the name, the button says which
    reply it looks for, the result is read out, and the focus stays in the
    thread.

## Docs and skills

1. `docs/format.md`: "Headers", "References and responses", and that private items do
   not have it.
2. README: "Ghosts", with the number, and the list of commands.
3. `docs/walkthrough.md`: facetcounter-test follows only Phil. Brian replies to
   Phil's post, and Phil answers. facetcounter-test sees the answer under a
   stand-in, presses "Look for it", and sees Brian's reply. Scenarios 28 and 29
   change where the number or what is hidden does.
4. The app, commands, connections, content and verbs skills.

## Done when

The new scenario passes in `npm run walkthrough`, and `npm run check` passes.

## Result

Built as planned, in one pull request.

1. The header: `docs/format.md` ("Headers", a new "Threads" under "References and
   responses", and "Private items"), and `thread` on `Item` and `NewItem` in
   `src/item.ts`. `writeItem` refuses one that a reader would ignore.
2. Writing: `reply create` in `src/verbs/reply.ts` takes it from the item answered,
   found by `inFeed` in `src/verbs/feed.ts` among what is on disk and what checks
   and lookups found. `editOwnItem` in `src/own/items.ts` keeps it.
3. Stand-ins: `standInsOf` and the changes to `buildThreads` in `src/feed.ts`, which
   gives them in `standIns`. `MissingView.ghost` is a `StandInView` in
   `src/views.ts`. `countGhosts` counts people.
4. The lookup: `openPeek` in `src/git.ts`, which `peek` now uses, and `lookFor`,
   with its memory beside the checks, in `src/ghosts.ts`. `threadsOf` in
   `src/verbs/feed.ts` puts what lookups found in the feed.
5. `ghost find` in `src/verbs/ghost.ts`, `src/cli.ts`, `site/verbs.ts` and the
   README. `hideGhosts` forgets the lookups in the post's thread too.
6. The app: `app/web/StandIn.tsx`, `Thread.tsx`, `CheckGhosts.tsx`, `Ghost.tsx`,
   `queries.ts`, `api.ts` and `style.css`.
7. Tests in `test/threads.test.ts`, `test/signing.test.ts`,
   `test/private.test.ts`, `test/message.test.ts`, `test/ghosts.test.ts`,
   `app/web/Ghost.test.tsx` and `app/web/accessibility.test.tsx`. What the tests
   of ghosts share moved to `test/ghosthelpers.ts`.

What differs from the plan:

1. The new scenario is 36, at the end of `docs/walkthrough.md`, and the script
   runs it after 34. Putting it after 29 would have renumbered six scenarios and
   their checks. Scenario 4 changed with the number, as 28 did.
2. "Hide ghosts" is also under a post of your own once a lookup found something
   in its thread: a connection can answer a ghost's reply to your post, and the
   check is offered only on a connection's post.
3. `earlier` in `StandInView` is always true. No lookup leaves a stand-in in a
   place where it has shown that nothing is missing above it: when it reaches the
   post, nothing stands in.
4. A lookup that reads 20 replies leaves the next as the stand-in, with "It
   stopped after 20 replies. Look again to go on." One that comes to a loop keeps
   what it read, and the feed shows the loop as it shows any other.
5. A file in a newer format counts as not found in a lookup, as one that fails.
6. `TellHost` says "reads" and not "copies", because a lookup keeps no copy.
7. `ghost find` refuses a `ref` with no stand-in as not found, so the route
   answers 404.

Left for later, as stubs: place-missing-connection-replies, ghost-post-placeholder
and thread-in-index.
