# Links to items

## Goal

A user can point at another item from the words of a post, a reply, an offer
or an event, and the reader shows it as a link, or as a small card of that
item when it stands on a line of its own. It is how someone says "see what
Phil wrote" and how a post is passed on to the people who read them. They
find the item to link to from the box they write in.

## Design

"Links to items" in the [README](../../README.md#links-to-items) says what a
link is to the user, and "Links to items" in the
[format](../../docs/format.md#links-to-items) has the address and the rules
for writers and readers. This plan has what our own tool and app do.

It waits for [reader-wide-search](../ready/reader-wide-search.md), because the
way to make a link is to search for the item as you write. That plan also
has the address that opens one item where it lives, which a link and a card
go to.

It takes the place of two stubs that were removed: a repost or a quote is a
post with a link in it, and a second `ref` on a reply had no use of its own.

### What was decided

1. A link is a Markdown link with the address `nntp2:<public key>/<contentid>`.
   `safeUrl` in `app/web/Markdown.ts` lets through only `https:`, `http:`
   and `mailto:` today, so an app that has not updated shows the words of a
   link with no link, and nothing breaks.
2. A link is not a response. It adds no `ref` and no `thread`, and moves
   nothing.
3. Inside a sentence it is a link. Alone in a paragraph it is a card.
4. It is to the item as it is now. No link names a version.
5. Showing a link fetches nothing. An item that is not here gets a
   placeholder with "Try to fetch", and the first press opens a dialog that
   explains what fetching tells a host, with "Do not show this again".
6. The author makes a link with a finder in the box they write in.
7. Public to public only. A private item, and so a message, has no link, and
   a link to a private item shows nothing of it.
   [links-in-private-items](../todo/links-in-private-items.md) has the rest.
8. Nothing shows what links to an item.

### Reading a link

1. `linksIn` in `src/links.ts` finds the links in a Markdown body: each with
   its key, its content id, its words, and whether it stands alone in its
   paragraph. An address with a version, or with anything else after
   `nntp2:`, is not one.
2. `Feed` gives, for each item that has links, what each names, worked out
   from the trees on disk:

| What is there                          | The view has                          |
|----------------------------------------|---------------------------------------|
| A public item of yours or a connection's | Its kind, author, title, first 200 characters, and where it opens |
| A private item, whether it opens or not | `private`, and the author             |
| Nothing, and a name is known for the key | `missing`, and the author            |
| Nothing, and no name is known           | `missing`, and the start of the key   |

3. An item with links is read as before. Links are worked out only for a
   public item whose type is `text/markdown`, and never for a photo's
   caption, which is text.
4. Where an item opens is `#/item/<public key>/<contentid>`, which
   reader-wide-search builds.

### Showing a link

1. A link in a sentence is a link to where the item opens, with the words
   the author gave it. When the item is missing or private it is not a link:
   the words are followed by "(not here)" or "(private)".
2. A link alone in a paragraph is a card: the kind, the author and the time,
   the title, and the first words as text, with no images. Pressing it opens
   the item. A card shows no card inside it.
3. A card for a missing item says "A post by brian that is not here", or "An
   item by someone you do not read", and has "Try to fetch". A card for a
   private item says "A private item by brian" and has no button.
4. An item shows at most five cards. The links after the fifth are links in
   the words.

### Try to fetch

1. `item find <public key>/<contentid>` reads that one item from its
   author's repository, as `ghost find` reads a missing reply, and with its
   code. The address is where the user or a connection says the author
   publishes. It reads the item's file and nothing else, verifies it, and
   keeps no copy.
2. With no address it refuses and says "None of your connections says where
   they publish." The card then has no button and says the same.
3. What it found shows in the card, in the colour of a ghost, until the app
   stops. A private item it found shows as private. One that is not there
   shows "It is not there now."
4. The first press opens a dialog: "Fetching reads this from the repository
   of someone you do not read. Their host can see that someone at your
   address asked for it. Nothing is kept." It has "Fetch", "Cancel" and "Do
   not show this again", which is a preference, `links.explainFetch`, and
   can be switched back under "Look" with the others.

### Making a link

1. The box for a post, a reply, an offer and an event gets "Link to an
   item". It opens a finder over the box: a field to type in, and under it
   the results of `search`, asked for with `public` and cut to eight, as
   the user types, each with its kind, author, title and line.
2. Typing `[[` in the box opens the finder too, with no reach for the
   button. What is typed after it goes into the finder's field. The two
   brackets are taken out when an item is chosen. Escape closes the finder
   and leaves them as they were typed, and the finder does not open again
   for those two. Under the box it says "Type [[ to link to an item".
3. The arrow keys move through the results, Enter chooses one, and the
   finder says how many there are to a screen reader. When it closes, the
   cursor is back in the box where it was.
4. Choosing one puts `[<title or first words>](nntp2:<key>/<id>)` where the
   cursor was. On an empty line it stands alone, and so shows as a card. The
   words between the brackets are selected, for typing over.
5. The finder leaves out private items, and is not offered in the box of a
   private post or of a message. `[[` there is two brackets and nothing
   more.

### The verbs

1. Writing has no new verb. `post create`, `reply create`, `offer create`,
   `event create` and `item edit` take a body with links typed by hand.
   `offer create` and `event create` do not exist yet: the refusals under 2
   are in the verbs that do, and the plans `offers` and `events` add theirs.
2. Each refuses a body with a link when the item is private, and a link to
   an item that is on disk and is private, and says which link.
3. `item find` is new, as above.
4. `feed show` prints a link as its words and the reference after them.

### Left out

1. Links from and to private items, and so a link in a message:
   [links-in-private-items](../todo/links-in-private-items.md). "Message" on
   an offer still gives the title.
2. What links to an item.
3. A link to one version, to a person, or to a tag.
   [mentions](../todo/mentions.md) is the one for a person.
4. Showing an item once when several people link to it.
5. Keeping a copy of what "Try to fetch" found.
6. Images in a card.

## Steps

1. `src/links.ts`: `linksIn`, with the test of what is and is not a link.
2. `src/feed.ts`, `src/views.ts`: what each link names, for each item.
3. The refusals in the verbs that write.
4. `item find`, its command and its route.
5. `app/web/Markdown.ts`: a link in a sentence, and a paragraph that is one
   link as a card. `ItemCard.tsx`: the card in each of its states.
6. The dialog and the preference.
7. `LinkFinder.tsx` and `useLinkFinder.ts`, and "Link to an item" in each
   box.
8. `style.css`: the card.
9. A scenario in `docs/walkthrough.md` and in the script: Brian writes a
   post with a link to Phil's on a line of its own, facetcounter-test, who
   reads both, sees the card and opens it, and someone who reads only Brian
   sees the placeholder and presses "Try to fetch".

## Tests

1. `linksIn`: a link in a sentence and one alone in a paragraph. An address
   with a version, with a bad key, with nothing after the slash and with
   `nntp2://` are not links. A link inside a code block is not one.
2. The feed: each row of the table. A link in a private item and in a
   photo's caption is worked out for nothing.
3. A post with a link is in its own thread only, the item it names does not
   move, and it has no `ref`.
4. Each verb refuses a link in a private item and a link to a private item
   on disk, with exit 2, and writes nothing. A link to an item that is not
   on disk is written.
5. `item find`: it finds the item and keeps no copy. A file that fails
   verification is not shown. No address refuses. An item that is not there
   says so.
6. `Markdown`: the words with a link, the card, "(not here)" and
   "(private)". The sixth lone link is a link in the words. A card shows no
   card inside it. `https:` links are as before.
7. The card: each state, and "Try to fetch" only on a missing one that has
   an address. The dialog opens on the first press and not after "Do not
   show this again". The card in the accessibility test.
8. Opening: a link and a card go to the address of the item.
9. The finder: typing searches, choosing puts the link at the cursor, alone
   on an empty line and inline in a sentence. It lists no private item and
   is not in the box of a message. It works with the keyboard alone.
10. `[[`: it opens the finder with the cursor in its field, and choosing
    takes the brackets out. Escape leaves them and puts the cursor back,
    and typing on does not open it again. `[[` inside a code block and in
    the box of a message opens nothing. One `[` opens nothing.

## Docs and skills

1. README: "Links to items" under "The idea" is written. Add `item find` to
   the commands, and the card, the finder and the dialog to "The local app".
   Take "The app does not have it yet" out.
2. `docs/format.md`: "Links to items" is written.
3. `docs/walkthrough.md` and `docs/accessibility.md`: the scenario, and
   making a link with the keyboard alone.
4. The content skill, for a link that is not a response. The web-platform
   skill, if the dialog or the finder does something it has no rule for.
5. `site/verbs.ts`, for `item find`.

## Done when

1. Brian writes "Phil explains it better than I can", presses "Link to an
   item", types "proving", chooses Phil's post and publishes.
2. facetcounter-test fetches and sees Phil's post as a card under Brian's
   words, and pressing it opens Phil's thread.
3. Someone who reads Brian and not Phil sees "A post by someone you do not
   read", presses "Try to fetch", reads the dialog, and sees the post.
4. `npm run check` passes.

## Result

Built as planned, in two pull requests. The first, #170, had steps 1 to 6 and 8:
reading, showing and fetching. The second had the finder, the scenario and
the docs. What the second touched:

1. `app/web/useLinkFinder.ts` and `app/web/LinkFinder.tsx`, new, with their
   tests, and `useHeldFeed` in `app/web/queries.ts`, which gives the feed that
   the page has and never asks for it.
2. `app/web/Compose.tsx` and `app/web/Respond.tsx`, where the reply box is now
   a component of its own, `ReplyForm`, so that an item has a finder only
   while it is being answered.
3. `app/web/style.css` for the finder, `app/types.ts` for the shapes of a search,
   and `app/web/testing.tsx`, whose popovers now close with Escape and give the
   focus back, as a browser's do.
4. Scenario 42 in `scripts/walkthrough.ts` and `docs/walkthrough.md`, a task in
   `docs/accessibility.md`, "The local app" in the README, and the app and
   web-platform skills.

What differs from the plan, or that it left open:

1. The boxes for an offer and an event have no finder, because neither is
   built. The box that edits a post or a reply has one, in `app/web/Own.tsx`,
   which the plan does not name: the user asked for it.
2. On an empty line straight under or over other words, the link gets an empty
   line between. In Markdown it would otherwise be in their paragraph, and show as
   a link and not as a card.
3. The first words of an item with no title are cut at 60 characters, as the
   words of a link and not a summary. An item with no words at all gives "A post by"
   and its author.
4. Marks in a title, such as brackets and `#`, get a backslash in the link, so
   that they do not end it or give the post a tag.
5. The first result is chosen from the start, so Enter takes it. The arrow keys
   go round from the last to the first.
6. `[[` opens nothing in a code span either, and only when it is typed: not when
   it is pasted, nor when a third bracket is typed after two.
7. A card and a link open the item at an address that
   `reader-wide-search` builds.
