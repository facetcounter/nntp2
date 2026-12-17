# Acknowledgements

## Goal

A reader can tell the author, with their signature, that they have read one
version of a post: they acknowledge it. The author can then sign that
acknowledgement back. After both, anyone who follows the two of them can see
that the reader acknowledged exactly that text, and that the author knows
they did.

## Design

### Words

"Acknowledge" is the word, in the format, the commands and the app. It means
that you tell the author, and everyone who follows you, that you read it. It
is not a mark that you keep for yourself, as "mark as read" would suggest.

### Two steps

1. **Acknowledge.** Brian follows Phil and reads one of Phil's posts. He
   presses "Acknowledge". His tool signs an acknowledgement in Brian's own
   tree. It names the version he read and the hash of its exact bytes.
2. **Confirm.** Phil pulls Brian's tree and sees the acknowledgement under
   his post. He presses "Confirm". His tool signs an acknowledgement of
   Brian's acknowledgement in Phil's own tree, holding a copy of Brian's
   file.

Afterwards:

1. Phil knows that Brian read the post, from Brian's signature.
2. Brian knows that Phil has seen his acknowledgement, from Phil's
   signature.
3. Anyone with Phil's tree can check both signatures, even if Brian takes his
   acknowledgement back, because Phil's file holds a copy of it.

It stops there. Phil cannot know that Brian saw the confirmation without a
third step, and that step would need a fourth, without end. Two steps give
what is wanted: each has signed, and each knows that the other has. The
app never says more than that.

### Why not change the post

A confirmation could go into the post itself. It does not, for three
reasons:

1. A post can change only through a new version. Then Brian's
   acknowledgement names a version that is no longer the latest, of a text
   he did not read.
2. Each confirmation would make another version, and readers would see the
   post as edited each time someone acknowledged it.
3. A separate item is like a reaction. The code to read, show and remove
   it already exists.

So the confirmation is its own item, and the app shows it on the post.

### The format

An acknowledgement is an item with:

1. `type: application/x-nntp2-ack`.
2. Exactly one `ref`, and it names a version: `<public key>/<contentid>/<version>`.
3. No `title` and no `file`.
4. A body that is the SHA-256 of the exact bytes of the file that the `ref`
   names, as 64 lowercase hex characters. For a confirmation, the body is
   that line, an empty line, and then the exact bytes of the acknowledgement
   being confirmed.

What it acknowledges decides what kind it is:

| Kind | Its `ref` names | Its body |
|------|-----------------|----------|
| An acknowledgement | An item that is not an acknowledgement, by someone else | The hash |
| A confirmation | Someone else's acknowledgement of an item by the confirmer | The hash, an empty line, and that acknowledgement's file |

Rules for readers:

1. An item of this type that breaks any rule above is missing.
2. In a confirmation, the copy has to be a valid signed file: an
   acknowledgement whose `ref` names an item by the confirmer, and whose
   SHA-256 is the first line. If not, the confirmation is missing. If the
   copy is valid, the confirmation stands even when the acknowledgement is
   no longer in its author's tree.
3. Any other chain is missing: an acknowledgement of your own item, a
   confirmation of a confirmation, or a confirmation of someone else's post.
4. A user acknowledges one version at most once. If a tree holds two, the
   reader counts one.
5. When the reader has the version that an acknowledgement names, and its
   hash is not the one in the acknowledgement, the author has changed that
   version in place. The app says that Brian acknowledged "another text of
   this version". This is the first use of a hash of exact content, which
   open question 3 of the format asks about.
6. An acknowledgement of an earlier version stays, and the app says
   "acknowledged an earlier version". An edit does not take any
   acknowledgement away.

### Private posts

An acknowledgement of a private post would show in public which post was
acknowledged. So, as for a reply or a reaction under "Writing" in the
private-posts plan, it is sealed to the same readers, and cannot be public.
The hash and the copy are inside. Otherwise the first acknowledgement of a
private post would publish its reference.

### What it gives away

A public acknowledgement says to everyone, for good, that Brian read Phil's
post and when. That is signal, and the rule in [signal](../todo/signal.md)
holds: accept it, and say so.

1. Nothing is ever acknowledged on its own. Opening, scrolling past or
   replying does not. Only "Acknowledge" and "Confirm" do.
2. The first time someone acknowledges something, the app says: "Everyone
   who follows you can see that you acknowledged this, and when. If Phil
   confirms it, Phil keeps a signed copy that you cannot take back." The
   choice is kept, as with the question before publishing.
3. Taking an acknowledgement back removes the item, as for a reaction.
   Copies stay, and a confirmation holds one. The app says so when you take
   back one that was confirmed.

### Showing it

1. Under an item, beside its reactions: "Acknowledged by Brian and Phil". A
   confirmed acknowledgement has a mark, and says "Acknowledged by Brian,
   confirmed".
2. On your own items, each acknowledgement that is not confirmed has a
   "Confirm" button, and the list has "Confirm all".
3. On others' items, "Acknowledge", which becomes "You acknowledged this"
   and then "You acknowledged this, and Phil confirmed".
4. You see an acknowledgement only if you pull its author's tree, and a
   confirmation only if you pull the confirmer's. Someone who pulls only Phil
   still sees Brian's confirmed acknowledgement, from the copy.
5. Acknowledgements are not replies. They are not in the thread and do not
   move it up the feed.

### Commands

1. `nntp2 acknowledgement create <ref>` acknowledges an item. A `ref` with
   no version takes the latest that you have. Given the key of an
   acknowledgement of your own item, it confirms that acknowledgement
   instead.
2. `nntp2 acknowledgement remove <ref>` takes back your acknowledgement or
   your confirmation.
3. `nntp2 feed` shows who acknowledged each item, as the app does.

## Steps

1. The format: "Acknowledgements" under "Items" in `docs/format.md`, and a
   note on open question 3.
2. `src/item.ts`: the type, and a check of the rules beside the one for
   reactions. It checks the copy in a confirmation with `readSigned`, as any
   signed file is checked.
3. `src/own/items.ts`: making an acknowledgement and a confirmation, and
   removing them. Each reads the file it acknowledges from disk, and hashes
   those exact bytes.
4. Private acknowledgements, with `sealContent`, as for reactions to a
   private post.
5. `src/feed.ts` and `src/views.ts`: who acknowledged each item, which
   acknowledgements are confirmed, an earlier version, another text.
6. The verbs, their routes, the commands and `site/verbs.ts`.
7. The app: "Acknowledge", "Confirm", "Confirm all", the warning, and the
   line under each item.
8. A walkthrough scenario: Phil posts, Brian acknowledges it, Phil confirms,
   and facetcounter-test, who follows both, sees "Acknowledged by Brian,
   confirmed".

## Tests

1. An acknowledgement and a confirmation open, verify and show as the table
   says.
2. Each is missing when it has no `ref`, two of them, a `ref` with no
   version, a title, a file, a body that is not 64 hex characters, or a hash
   that does not match its copy.
3. An acknowledgement of your own item, a confirmation of a confirmation,
   and a confirmation of an acknowledgement of someone else's item are
   missing.
4. A confirmation whose copy has a bad signature, or names another item, is
   missing.
5. A confirmation stands after the acknowledgement is removed from its
   author's tree.
6. An acknowledgement of version 1 still shows after version 2. A version
   changed in place shows "another text".
7. Two acknowledgements of one version count once.
8. Nothing is acknowledged by opening, replying or reacting.
9. Acknowledgements and confirmations of a private post are sealed to its
   readers, and nobody else sees that they exist.
10. One bad acknowledgement never stops the rest of the feed.

## Docs and skills

1. Format: "Acknowledgements" under "Items", and open question 3.
2. README: the commands, the line under each item in the feed, and what an
   acknowledgement tells everyone.
3. Content skill: the new type, beside reactions. Commands and app skills:
   the new verbs and buttons.
4. Walkthrough: the new scenario, and its row in the table of commands.

## Done when

`npm run walkthrough` passes with the new scenario: Phil posts, Brian
acknowledges it, Phil confirms, and facetcounter-test sees "Acknowledged by
Brian, confirmed". `npm run check` passes.

## Result

Built as planned. What it touched:

1. `docs/format.md`: "Acknowledgements" under "Items", the type in the table
   of headers, the rule that a `thread` on one is ignored, and a note on open
   question 3.
2. `src/acknowledgement.ts`, new: the type, the body, and the rules that the
   writer and the reader share. `src/item.ts` calls them, gives every item
   the SHA-256 of its file as `hash`, and gives an acknowledgement what it says
   as `acknowledgement`, with the copy in a confirmation read and verified.
3. `src/own/items.ts`: `acknowledge`, `unacknowledge`, `ownAcknowledgements`.
   `src/tree.ts`: `readContentFiles`, which gives each version with its bytes.
4. `src/feed.ts` and `src/views.ts`: `acknowledgements` on a `ThreadView`, with
   `confirmed`, `earlier` and `otherText`. `src/ghosts.ts` and
   `src/own/publish.ts` treat one as they treat a reaction.
5. `src/verbs/acknowledgement.ts`, the commands in `src/cli.ts`, the line under
   each item in `feed show`, `site/verbs.ts`, and the words in `src/privacy.ts`.
6. The app: `app/web/Acknowledgements.tsx` and `useAcknowledgements.ts`, under
   each item in `Thread.tsx`.
7. Scenario 38 in `scripts/walkthrough.ts` and `docs/walkthrough.md`.
8. Tests: `test/acknowledgements.test.ts`, `app/web/Acknowledgements.test.tsx`,
   and the lists of verbs in the tests that have them.

What differs from the plan, and why:

1. The rules are in `src/acknowledgement.ts` and not beside those for
   reactions in `src/item.ts`, which group votes changes too. `src/item.ts`
   only calls them.
2. A confirmation reads its copy with the same encryption key, and the copy
   may not be a confirmation itself, so a chain of copies is never read.
3. In the walkthrough, facetcounter-test follows only Phil when scenario 38
   starts. They first see Brian's acknowledgement from the copy in Phil's
   confirmation, under the start of Brian's key, and then add Brian again and
   see "Acknowledged by brian, confirmed".
4. A private item asks nothing before it is acknowledged. The warning is about
   everyone who follows you, and a private acknowledgement is sealed to the
   item's readers.
5. "Take back" is under your acknowledgement in the app, as pressing a
   reaction again takes it back.

Left for later: a file that `repository upgrade` signs again in a newer format
has other bytes, so an acknowledgement of it then says "another text of this
version". There is only one format so far.
