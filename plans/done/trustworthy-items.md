# Mark an item as trustworthy

## Goal

A user can mark a post or a reply as trustworthy: they say, with their
signature, that they believe what it says. Everyone who follows them sees
their name under it. If the author then changes the text, the mark does not
carry over to the new text.

## Design

### What a mark means

1. It says "I believe that what this says can be relied on". It is about one
   text, and not about its author. How well you know and trust a person
   belongs on the connection: see
   [connection-qualifiers](../done/connection-qualifiers.md).
2. It is a claim by the person who made it, and no proof. The app always
   names who made it, and never says that an item "is trustworthy".
3. It is different from an acknowledgement, which says only "I read this":
   see acknowledgements. Neither implies the other.
4. Nothing is ever marked on its own. Reading, replying and reacting do not
   mark anything.

### Why not an emoji reaction

1. An emoji means what each person takes it to mean. ✅ can say "done",
   "agreed" or "seen". This mark has one meaning, which the app explains
   before you make it.
2. A reaction belongs to the content in every version. A mark must not: an
   author could collect marks and then change the text under them.

So it is a new `type`, and the app shows it apart from the reactions.

### The format

A trust mark is an item with:

1. `type: application/x-nntp2-trustmark`.
2. Exactly one `ref`, and it names a version:
   `<public key>/<contentid>/<version>`.
3. No `title` and no `file`.
4. A body that is the text hash of that version, as 64 lowercase hex
   characters, and nothing else.

The **text hash** is the SHA-256 of these, in UTF-8, in this order: the
lines `type: <value>`, `title: <value>` if there is a title, and
`ref: <value>` for each `ref` in the order of the file, each ending in one
newline; then one more newline; then the exact bytes of the body. For a
private item these are the inner headers and the inner body.

It is not a hash of the whole file, because bringing a file forward to a
newer format changes its bytes and its signature and not what it says.
Every mark on it would then be lost. An image needs nothing more: the body
names it by its own hash.

Rules for readers:

1. An item of this type that breaks any rule above is missing.
2. A mark on your own item, on a reaction, on a message or on another mark
   is ignored.
3. A person counts once for each piece of content. Their mark on the version
   shown comes before one on another version.
4. A mark **holds** when its `ref` names the version shown and its hash is
   the text hash of that version. Any other mark is for **another text**: an
   earlier version, or a version that its author changed in place.
5. To take a mark back, the user removes the item. Copies may remain.

A version of nntp2 from before this plan does not know the type. It shows a
mark as a reply that it cannot show. That does no harm, and the format needs
no new version number for it.

### Whose marks are shown

1. Only yours and those of your connections. A mark by a ghost is ignored,
   even when their repository was read. Otherwise anyone could make many
   keys and mark their own posts with them.
2. There are names and no score. A number invites people to compare posts,
   and it means nothing when it counts only the people you follow.
3. Marks change nothing else: not the order of the feed, not what is fetched
   and not what is hidden. A new mark does not move a thread up.
4. A mark on an item that you do not have is not shown, and makes no
   placeholder.

### What the app shows

1. Under an item, on a line of its own above the reactions: "Phil marked this
   as trustworthy", or "You, Brian and Phil marked this as trustworthy".
2. Marks for another text are on a second line, in muted text: "Brian marked
   a different version of this as trustworthy".
3. With no marks there is no line. The app never points out that nobody
   marked something.
4. On other people's items, beside "Reply", a button "Mark as trustworthy".
   It opens a small box that says: "This says that you believe what this post
   says. Everyone who follows you can see it, with your name. If Phil edits
   the post, your mark stays with the text you read." The box has "Mark as
   trustworthy" and "Cancel". For a private item, the second sentence names
   the people who can read it.
5. When your mark holds, the button is "Take back your mark". Afterwards the
   app says that copies may remain, as it does for a reaction.
6. When your mark is for another text, the button is "Mark this version as
   trustworthy". The old mark is removed when the new one is written.
7. The button is not on your own items, on a placeholder or on a message.

### Private items

A mark on a private item would show in public what it refers to. It is
sealed to the same readers, with `sameReaders` in `src/verbs/readers.ts`, as
a reaction is. The app names anyone left out.

### Commands

| Verb | Input | Command |
|------|-------|---------|
| `trustmark create` | `ref` | `nntp2 trustmark create <ref>` |
| `trustmark remove` | `ref` | `nntp2 trustmark remove <ref>` |

1. `create` needs the version on this computer, since it hashes the text. A
   `ref` with no version takes the latest that is here. It is refused for
   your own item, a reaction, a message, another mark and an item that is
   missing.
2. The app sends the version on the screen. If a fetch brought a newer one
   in the meantime, the mark is still for the text that the user read.
3. Marking the same text again writes nothing.
4. `remove` takes back your mark on that content, whichever version it names.
5. `nntp2 feed` prints the same two lines as the app.

### What it gives away

A public mark says for good that you read this, when you marked it, and that
you believed it. Taking it back does not remove that from copies or from the
history of your repository. The rule in [signal](../todo/signal.md) holds:
accept it, and say so.

### Left out

1. **A mark for "not trustworthy".** A bad word about what someone wrote
   needs thought about abuse and about who sees it. It belongs to
   [reputation](../todo/reputation.md). To disagree, write a reply.
2. **A reason or a level.** A reply gives a reason better.
3. **Marks from people you do not follow**, and any total. Also reputation.
4. **Sorting or filtering by marks.**

## Steps

1. The format: "Trust marks" after "Reactions" in `docs/format.md`, with the
   type in the table of headers, and a note on open question 3, "Pinning
   exact content".
2. `src/item.ts`: the type, `isTrustmark`, the check of its rules beside
   `checkReaction`, and `textHash`, which uses WebCrypto.
3. `src/own/items.ts`: making and removing a mark. `edit` refuses a mark, as
   it refuses a reaction.
4. `src/feed.ts` and `src/views.ts`: `ThreadView` gets the marks that hold and
   those for another text. `buildThreads` cannot wait for a hash, so the
   caller works out the hashes of the marked versions first and passes them
   in. Marks are kept out of replies, activity, placeholders,
   `repliesUnder` and the counts of ghosts.
5. `src/verbs/trustmark.ts`, its routes, its commands and `site/verbs.ts`.
6. `describe` in `src/own/publish.ts`: "your trust mark", in the list of what
   is not published.
7. The app: the two lines, the button and its box, and `involves.ts`, so that
   showing one person also finds what they marked.
8. A walkthrough scenario, and the documents.

## Tests

1. A mark is written, read back and shown with the name of who made it.
2. It is missing with no `ref`, two of them, a `ref` with no version, a
   title, a file, or a body that is not 64 lowercase hex characters.
3. After an edit, the mark moves to the "different version" line. Marking
   again leaves one mark in the tree.
4. A version changed in place, in its body, its title or its `ref`, no longer
   has a mark that holds. A file brought forward to a newer format still has
   it.
5. A mark by its author, by a ghost, on a reaction, on a message and on
   another mark is ignored.
6. Two marks by one person count once.
7. A mark does not change the order of the feed, is never shown as a reply,
   and makes no placeholder for missing content.
8. A mark on a private item is sealed to its readers, opens for them, and
   nobody else is shown that it exists as a mark.
9. `create` refuses each case listed under "Commands", and writes nothing the
   second time. `remove` says how many it removed.
10. One bad mark never stops the rest of the feed.
11. The app: the box opens, says who can see the mark and gives the focus
    back. The accessibility tests cover the button and the box.

## Docs and skills

1. Format: as in step 1.
2. README: the commands, the feed, and under "Trust" what a mark does and
   does not say.
3. Skills: content, for the new type beside reactions. App and front-end, if
   the button or its box adds a pattern.
4. `docs/accessibility.md`: marking an item and taking it back.
5. `docs/walkthrough.md`: the new scenario, and its row in the table of
   commands.

## Done when

1. Phil posts, Brian marks it and publishes, and facetcounter-test, who
   follows both, sees "Brian marked this as trustworthy" after a fetch.
2. Phil edits the post, and after a fetch facetcounter-test sees that Brian
   marked a different version.
3. `npm run check` and `npm run walkthrough` pass.

## Result

Built as planned. What it touched:

1. `docs/format.md`: "Trust marks" after "Acknowledgements", the type in the
   table of headers, the rule that a `thread` on one is ignored, and a note on
   open question 3.
2. `src/trustmark.ts`, new: the type, the rules, `textHash` and `markedTexts`.
   `src/item.ts` calls the rules, and has `canBeMarked`.
3. `src/own/items.ts`: `markTrustworthy` and `unmarkTrustworthy`. `edit` refuses
   a mark. `src/own/publish.ts` calls one "your trust mark".
4. `src/feed.ts` and `src/views.ts`: `trustmarks` on a `ThreadView`, each with
   `otherText` when it does not hold. `src/ghosts.ts` and `src/answers.ts` leave
   marks out of replies and counts.
5. `src/verbs/trustmark.ts`, its commands, the two lines in `feed show`,
   `site/verbs.ts`, and the words in `src/privacy.ts`.
6. The app: `app/web/Trustmarks.tsx` and `useTrustmark.ts`, in `Thread.tsx` and
   beside "Reply" in `Respond.tsx`, and `involves.ts`.
7. Scenario 40 in `scripts/walkthrough.ts` and `docs/walkthrough.md`.
8. Tests: `test/trustmarks.test.ts`, `app/web/Trustmarks.test.tsx`, and the lists
   of verbs in the tests that have them.

What differs from the plan, and why:

1. The rules are in `src/trustmark.ts` and not beside those for reactions,
   as those for acknowledgements are in a file of their own.
2. A mark on an acknowledgement, a motion, a vote or a result is ignored, and
   `create` refuses it. The plan is older than these types. What a motion says is
   partly in headers that the text hash leaves out, so its options could change
   under a mark.
3. A ghost's item has no button. Its file is in no connection's copy, which
   `create` reads, as for an acknowledgement.
4. Marks are not counted in how often two people answered each other, which is
   of replies and reactions.
5. The command says who can see a mark in words that fit a public and a private
   item, because it speaks before it has read the item.
