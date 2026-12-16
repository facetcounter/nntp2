# Ghosts in your feed

## Goal

Your connections talk with people you do not follow. Those people are ghosts
in your feed, and they show in two places:

1. **Where a connection answers a ghost.** A reply that answers only a ghost
   no longer stands in the feed as a placeholder with nothing around it. A
   ghost beside the connection's name says that they answer people you
   cannot see, with how many new answers came in on the last fetch. It leads
   to a page of those people, with what the connection's profile says about
   each, and a preview of each one's public posts.
2. **Where a ghost answers a connection.** Beside each post of a
   connection's, "Check for ghosts" looks for public replies from the
   author's own connections, and shows them in the thread, coloured as
   ghosts, each with a ghost that leads to the ghost page.

The feed itself still shows only you and your connections. Nothing of a
ghost's is fetched or shown until you ask for it.

## Design

### Words

1. **A ghost** is a public key that is neither yours nor one of your
   connections, which your connections' content touches: a connection
   answers it, follows it, or is answered by it.
2. **Ghost content** of a connection is a thread whose top is missing and
   was written by a ghost: the connection's replies and reactions to
   something you do not have, because you do not pull its author.
3. **A ghost copy** is a copy of a ghost's repository, made only when you
   preview a ghost or check a post for ghosts. See "Ghost copies".

### What leaves the feed

1. Today a thread whose top is missing shows a placeholder, with the replies
   and reactions under it. When the author of that top is a ghost, the whole
   thread leaves the feed.
2. A thread whose missing top was written by you or by a connection stays as
   it is. That content was removed, or has not been fetched yet.
3. A thread that holds any content of yours stays, even under a ghost. You
   took part, and it would be strange for your own words to go.
4. The reader threads a reply under its first `ref`. So when Phil answers a
   ghost's reply to Phil's own post, Phil's answer is ghost content too, and
   leaves the feed. "Check for ghosts" on that post brings it back, in its
   place: see below.
5. Private items that you can open follow the same rules. Those you cannot
   open are not in the feed already.

### The ghost by a name

1. **Before a fetch.** `update` in `src/git.ts` writes the commit the copy is
   at to `refs/nntp2/before-fetch` in that copy's own git directory, after
   the fetch has worked and just before the reset. Copies are under
   `connections/`, which is never published, and the ref is never pushed. A
   fetch that fails leaves the ref as it was.
2. **New ghost content** of a connection is the ghost content whose files are
   in the copy now and were not at `before-fetch`:
   `git diff --name-only --diff-filter=A before-fetch HEAD`. A new version of
   an item is a new file, so it counts. A copy with no `before-fetch`, which
   was just cloned, counts all its ghost content as new.
3. **What shows** beside the connection's name:
   1. A ghost and a number, the items of new ghost content, when there are
      any.
   2. An empty ghost, when the last fetch brought none but the copy has
      some.
   3. Nothing, when the copy has none.
4. A fetch that brings nothing new writes `before-fetch` at the same commit,
   so the number goes and the empty ghost stays. That is what "only the most
   recent fetch" means.
5. It shows beside the connection's name on each of their items in the
   feed, and in their row where connections are listed. Each is a link with
   a name that says it all: "Phil answered 3 people you do not follow in the
   last fetch", or "Phil answers people you do not follow". The ghost is an
   icon in `currentColor`, as the
   [accessibility skill](../../.claude/skills/accessibility/SKILL.md) asks,
   and is hidden from screen readers, which read the name.
6. The feed works it out each time it is built, as it does reactions. It
   stores nothing. The list of added files is read once for each copy and
   kept in memory by the two commits.

### Ghost copies

Previewing a ghost and checking a post both read ghosts' repositories. They
share one way of doing it.

1. A ghost copy is a shallow clone, `--depth=1`, in `ghosts.dir`: a new
   setting, `ghosts` by default, beside `connections`, with the variable
   `NNTP2_GHOSTS_DIR`. It has one folder for each public key. A later
   preview or check runs a shallow fetch there, not a new clone.
2. It is a cache. Nothing else reads it: not the feed, not a fetch, not a
   publish. Deleting it loses nothing. The setting is refused when it is,
   holds, or is inside `me/`, the connections directory or the code, as
   `issues/open/fetch-deletes-me.md` asks of `connections.dir`.
3. It is read as any connection is: anonymously, over HTTPS, with the same
   time limit and the same rules for what is in it.
4. A ghost has a copy only when some connection of yours has a `connection`
   line for them, because only that line gives a location. The copy is of
   that location, and only the tree of the key in that line is read: every
   item is verified against it. When two connections give two locations for
   one key, the first that reads wins, and the page says which.
5. When a ghost becomes your connection, their ghost copy is deleted. A
   connection's copy is made as it always is.
6. Reading a ghost's repository tells its host that someone at your address
   read it, as reading a connection's does. The first time, the app says so.

### The ghost page

A page for one connection, "People Phil answers or follows that you do not".
Each ghost is a section. Those Phil answers come first, the one answered most
recently at the top, then those who answered Phil in a check, then the rest
of Phil's connections. Each section has:

1. **Who they are, as Phil says.** Names come from your own connections, and
   a name from anyone else is always said to be theirs:
   1. With a `connection` line for them in Phil's profile: "Phil follows them
      as brianKantor", and "and calls them brian" when the line has an
      alias.
   2. With none: "Phil does not follow them".
   3. The start of the public key as the heading, as for any key with no
      name, and the whole key in a button that copies it.
2. **What Phil's line says**: the `type` and the `location`. This is all that
   a line holds today. See [connection-qualifiers](../ready/connection-qualifiers.md)
   for what could be added.
3. **Who else follows them**: each of your connections whose profile has a
   line for that key, in the same words: "Brian follows them as phil".
4. **What can be worked out**: how many of Phil's items answer them, how many
   of theirs answer Phil, from ghost copies, and the first and latest
   `created` of those.
5. **Phil's answers**, behind "Show Phil's answers", newest first. They are
   Phil's own signed items, shown as in the feed. Each is under what it
   answers, when the ghost copy has it, and under a placeholder when not.
6. **Their public posts**, behind "Preview their posts": their posts that
   are not replies, newest first, as in the feed and coloured as ghosts.
   Pressing it makes or updates the ghost copy. With no location for them,
   it says: "None of your connections says where they publish."

A preview shows text and the description of each image, not the image. The
images of a ghost are not served, as only those of you and your connections
are. Their replies and reactions under their posts are not shown.

### Check for ghosts

1. Each post of a connection's has "Check for ghosts". It reads the ghost
   copy of every key in the post author's `connection` lines that is a ghost
   to you: not you, and not one of your connections, whose replies are in the
   feed already.
2. It finds the replies, at any depth, to that post: items in those ghost
   copies whose first `ref` is the post or another reply found, and the
   connections' ghost content that answers one of them, which comes back out
   of the ghost page into the thread.
3. They show in the thread, in their place, coloured as ghosts: the colour
   is a custom property of each theme, `--ghost`, that passes the contrast
   check for text, and the item is marked with words for a screen reader,
   "ghost". Each has a ghost beside its author that leads to the author's
   section of the post author's ghost page.
4. The author is named as on the ghost page: "brianKantor, as Phil follows
   them", or the start of the key.
5. While it runs, the button says how far it has got, "Checked 4 of 11",
   reading 4 at once. A copy that cannot be read is left out, and a line at
   the end says how many, with a link to the ghost page, where each says
   why. Nothing about one failure stops the rest.
6. What was found stays in the server's memory until it stops, and the post
   shows it each time the feed is built. "Hide ghosts" puts the post back as
   it was. Pressing "Check for ghosts" again updates the copies.
7. You can reply and react to a ghost's reply as to any item. Your reply is
   yours, so its thread stays in the feed, as rule 3 of "What leaves the
   feed" says, under a placeholder after the server stops.

### The verbs

| Verb | Reads or changes | Input | Result | Command | Route |
|------|------------------|-------|--------|---------|-------|
| `ghost list` | reads | `connection` | `Ghosts` | `ghost list <connection>` | `GET /api/ghost/list` |
| `ghost preview` | changes the ghost copies | `key` | `GhostPosts` | `ghost preview <key>` | `POST /api/ghost/preview` |
| `ghost check` | changes the ghost copies | `ref` | `Feed` | `ghost check <ref>` | `POST /api/ghost/check` |

1. `ghost list` gives, for one connection, each ghost with the facts above
   and the connection's items to each. It reads no network.
2. `ghost preview` and `ghost check` use the network. They change nothing in
   `me/` or `connections/`.
3. The `Feed` gets `ghosts`, by public key, for each connection that has
   any: `{ latest: number }`, which is 0 for the empty ghost. An `ItemView`
   from a ghost copy has `ghost: true`.
4. `nntp2 feed` prints the ghost and the number after a connection's name,
   as `👻 3` and `👻`, and a ghost's item with `👻` before its author.

## Steps

1. `src/git.ts`: `before-fetch` in `update`, and a function that lists the
   files added since it.
2. `src/feed.ts` and `src/views.ts`: ghost content, the threads that leave,
   `ghosts` in `Feed`, and ghost items in a thread.
3. The setting `ghosts.dir`, with its check, and `src/ghosts.ts`: making,
   updating and reading ghost copies, and deleting one when its key becomes
   a connection.
4. The verbs, their routes, their commands and `site/verbs.ts`.
5. The app: the ghost beside a name, the ghost page in `app/web/usePage.ts`
   with focus on its heading, "Preview their posts", "Check for ghosts" with
   its progress, "Hide ghosts", and `--ghost` in every theme.
6. Two walkthrough scenarios.
7. The stub [connection-qualifiers](../ready/connection-qualifiers.md), which
   this plan adds.

## Tests

1. A thread whose top is a ghost's missing content is not in the feed, and
   its items are on that connection's ghost page.
2. A thread whose missing top was written by a connection, or by you, still
   shows its placeholder.
3. A thread under a ghost that holds a reply of yours stays.
4. After a fetch that brings 2 items of ghost content, the number is 2.
   After a fetch that brings none, the ghost is empty. A connection with no
   ghost content has no ghost.
5. A copy that was just cloned counts all its ghost content.
6. A fetch that fails leaves the number as it was.
7. `before-fetch` is never in `me/`, never pushed, and never read from a
   connection's repository.
8. The ghost page says "follows them as", "calls them" and "does not follow
   them" from Phil's line, and lists another connection that follows the
   same key.
9. A preview shows a ghost's posts and not their replies, verified against
   the key in the connection's line. A repository that holds another key's
   profile, or none, previews nothing and says why. A ghost with no location
   says so.
10. A check finds a ghost's reply to a post, and a reply to that reply, and
    puts the connection's hidden answer back in its place. A reply to
    another post is not shown. A copy that fails is counted, and the others
    still show.
11. `ghosts.dir` is refused when it is or holds `me/`, the connections
    directory or the code. Nothing but a preview or a check writes there,
    and a fetch never deletes or reads it.
12. A ghost who becomes a connection loses their ghost copy, and their items
    show as a connection's.
13. A private item to a ghost that you can open is ghost content. One you
    cannot open is in neither the feed nor the page.
14. The app: the link's name, the number, the empty ghost, the focus on the
    page's heading, the progress of a check, `--ghost` passing the contrast
    check in every theme, and "ghost" read out for a ghost's item.

## Docs and skills

1. README: "Trust" and "The reader": what leaves the feed, the ghost, ghost
   copies and what they tell a host, and names that are always said to be a
   connection's. "Configuration": `ghosts.dir`.
2. `docs/walkthrough.md`: two scenarios with facetcounter-test, who follows
   Phil only, while Phil follows Brian.
   1. Phil replies to Brian's post. facetcounter-test fetches, and sees no
      thread, a ghost and 1 by Phil's name. On the page: "Phil follows them
      as brianKantor", with 1 answer, and "Preview their posts" shows
      Brian's post.
   2. Brian replies to Phil's post. facetcounter-test presses "Check for
      ghosts" on it, and sees Brian's reply in the thread, as a ghost.
3. The app, commands, connections, front-end and verbs skills.

## Done when

`npm run walkthrough` passes with the two new scenarios, and
`npm run check` passes.

## Result

Built as planned. The copies and what is known about each ghost are in
`src/ghosts.ts`, the verbs in `src/verbs/ghost.ts`, what leaves the feed in
`src/feed.ts`, and `before-fetch` in `src/git.ts`. The page is
`app/web/GhostPage.tsx`, with `Ghost.tsx`, `CheckGhosts.tsx`, `TellHost.tsx`
and `useToldOnce.ts` beside it. The tests are in `test/ghosts.test.ts` and
`app/web/Ghost.test.tsx`, and in those of each file that changed.

What differs from the plan, or was left open by it:

1. **The label counts answers, not people.** It says "philLapsley answered
   people you do not follow 3 times in the last fetch". The number is of items,
   and "answered 3 people" is false when one person got several.
2. **Added files are found with `diff-tree --no-renames`.** With
   `--diff-filter=A` alone, git leaves out a new file that looks like a renamed
   one.
3. **Only HTTPS is read for a ghost.** The address comes from someone else's
   profile, and the user never saw it. Git refuses a path on the computer and
   every other protocol. An SSH address on GitHub is read over HTTPS, as a
   connection's is.
4. **Two routes are no verb:** `GET /api/ghost/progress` and
   `POST /api/ghost/hide`. Only the server's own process knows how far a check
   is and what it found.
5. **A private post cannot be checked.** Every reply to it is private, so there
   is nothing to find.
6. **`Feed` also has `checks`, and `ItemView` has `followed`**: what each check
   read and missed, and what the post's author calls the ghost.
7. **In a hidden thread, each connection's items are that connection's ghost
   content**, also when one answers another there.
8. **A thread that stays because something in it is yours still counts** as
   ghost content, for the number and the page.
9. **The page is reached from a ghost or from a check that failed.** A
   connection who follows people you do not, and answers none of them, has no
   link to theirs. `ghost list` shows it.
10. **Scenario 4 of the walkthrough changed.** It showed a placeholder for a
    post by someone facetcounter-test does not follow. That is now a ghost.
11. **The walkthrough script waits before it publishes.** It pressed "Publish"
    before the page had read its list of changes again, so scenario 3 failed,
    also without this work. `caughtUp` in `scripts/walkthrough.ts` waits for it.
