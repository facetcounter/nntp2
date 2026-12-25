# Offers

## Goal

A user can offer something to the people who read them: a thing to give away,
a thing to lend, help with something, or something to teach. Their connections
see offers in a tab of their own, and message the author from any offer to
arrange it. The owner of a thing switches it between available and not
available, and anyone can show interest in help or teaching. People give to
those they know before they sell to strangers, and a plain post cannot say
whether the thing is still there.

## Design

"Offers" in the [README](../../README.md#offers) says what an offer is to the
user, and "Offers" in the [format](../../docs/format.md#offers) has the
headers and the rules for writers and readers. This plan has what our own
tool and app do.

It builds on [photo-feed](../done/photo-feed.md), which put `feed` on an
`Item`, took a kind of post out of the threads, and added the first tab that
belongs to one kind of content. This plan does the same a second time:
`ownFeed` and `takeApart` in `src/feed.ts` are where a kind with a tab of
its own is added.

"Answers" in the format has the item that says someone is interested. This
plan builds it, and [events](../ready/events.md) uses it again for yes, no and maybe.
The dates of a `teach` offer are events, and
[scheduled-offers](../ready/scheduled-offers.md) puts them on the offer.

### What was decided

1. An offer is an ordinary post with `feed: offers` and an `offer` header for
   its kind, so nothing needs a new `nntp2` version or a changeset. An app
   that has not updated shows it as a post.
2. The kinds are `give`, `lend`, `help` and `teach`. The format lets a kind be
   any word, so more can come without changing it. Our tool writes these four
   only, and shows another kind as "Offer".
3. Offers show only in the "Offers" tab, and not among the posts.
4. Every offer has "Message", which opens the chat with its author. Who gets
   a thing is agreed there, in private, and the offer never says who.
5. A thing to give away or to lend has one switch for its owner: available
   or not available. Nobody asks for it in the offer itself.
6. Help and teaching have "Interested". It is an answer, an item of its
   own kind with the one word `interested`, and not an emoji. Everyone who
   reads the offer sees who is interested. They have the same switch, for
   an author who takes on no more for now.
7. Any offer can have a last day, `until`, after which it has ended.
8. The author sees the interest only of people they read, and can be
   messaged only by them. The app says so to someone the author does not
   read, before they press anything.
9. Where to collect a thing and what the author wants in trade are words in
   the body or in a message. Money is never part of an offer.

### What an offer is

1. A title of at most 100 characters, which is required, and a body in
   Markdown as a post has, which may be empty.
2. Up to four images, and tags found in the body by `tagsIn`, as on any post.
3. `offer`, and at most one each of `available` and `until`.
4. The states, worked out by `offerState` in `src/offers.ts` from the latest
   version and a clock that is handed to it:

| State         | When                                 | The app says         |
|---------------|--------------------------------------|----------------------|
| `available`   | Neither of the others                | "Available"          |
| `unavailable` | `available: no`, and not `ended`     | "Not available"      |
| `ended`       | `until` is not after the clock       | "Ended on 3 January" |

### The verbs

Follow the [verbs skill](../../.claude/skills/verbs/SKILL.md) for the names.
The thing is `offer`.

1. `offer create <give | lend | help | teach> --title <t> [-m <text>]
   [--image <file>]... [--until <time>]` writes an offer. It refuses a kind
   that is not one of the four, a title that is empty or over 100 characters,
   and an `until` that is not after now.
2. `offer edit <content> [--available <yes | no>] [--until <time | none>]`
   writes the next version with the state changed and everything else kept.
   It refuses an offer that is not yours, and one with neither option.
3. `item edit` on an offer changes the title, the text and the images, and
   keeps `feed`, `offer`, `available` and `until` as they are. `item remove`
   works as on any post.
4. `offer list [--kind <kind>] [--tag <tag>] [--ended]` lists the offers: the
   kind, the title, who, the state, and how many are interested on a `help`
   or a `teach`.
5. `answer create <ref> <interested | yes | no | maybe>` writes an answer,
   or the next version of the one the user has for that content already.
   `answer remove <ref>` takes it back. This plan accepts only `interested`,
   and only on a `help` or a `teach` that the user has a copy of. It refuses
   your own offer.
6. Messaging has no new verb. The app opens the chat, and the message is
   sent by the verb that sends any message.

### The feed

1. `Feed` gets `offers`: each with its item, its kind, its state, its tags,
   its replies as a thread, and whether the author reads the user. A `help`
   or a `teach` also has who is interested, and whether the user is.
2. Whether the author reads the user is whether the author's profile, as the
   user's copy has it, lists the user's key among its connections.
3. The threads of `Feed` no longer have offers. A reaction to an offer is in
   neither list, and an answer is never a reply.
4. The order is latest first, by the `created` of each offer's first version.
   An edit, an answer or a reply does not move an offer.
5. `feed show` gets no option for offers. `offer list` is the command.

### The tab

1. "Offers" is the fifth tab, after "Photos", at `#/offers`.
2. At its top is the box to write one: the kind as four radio buttons, "Give
   away", "Lend", "Help" and "Teach", then "Title", the text, "Add images",
   "Last day (optional)" and "Offer".
3. Over the list are buttons for "All" and each kind, at `#/offers/<kind>`.
   A tag in an offer is a link to `#/offers/tag/<tag>`. A kind and a tag are
   both one word, so the tag has its own part of the address. Choosing a
   connection at the side shows only their offers.
4. Each offer is a card: the kind and the state, the title, the author and
   the time, the text and the images. The replies are under it, with the box
   to reply.
5. On someone else's offer is "Message Phil". It opens the chat with Phil on
   the page of messages, with "About “A bread tin, two pound”: " in the box,
   which the user can change. Nothing is written until they send it. When
   Phil does not read the user, the button cannot be pressed and beside it
   is "Phil does not read you, so you cannot message them."
6. On a `help` or a `teach` is the button "Interested", pressed when you
   are, with "2 interested: Brian and Phil" beside it. When the
   author does not read the user, under it is "Phil does not read you, and
   will not see this." On your own it has under it "You see only the people
   you read."
7. On your own offer is a switch, "Available", which writes the next
   version. Each of yours also has "Edit" and "Remove".
8. Offers that have ended are not in the list. "Show ended" under the list
   shows them too, greyed. One that is not available stays in the list,
   greyed, with "Not available".
9. The tab has no colours of its own. It uses the theme, as the posts do.

### Left out

1. Dates for teaching: [scheduled-offers](../ready/scheduled-offers.md).
2. Asking for something you need, as the opposite of an offer. It gets a
   stub, `wants`, when this is done.
3. Saying in the offer who has a thing, and a history of who had it.
4. A limit on how many can be interested, and the author answering each.
5. A kind of your own choosing in our tool.
6. Private offers, which wait for images in private items.
7. A message that names the offer. The title in its text is all that ties
   them. A message is private, and
   [links-in-private-items](../todo/links-in-private-items.md) has links
   in those.
8. A place as anything but words, and money.

## Steps

1. `src/item.ts`, `src/own/items.ts`: `offer`, `available` and `until` on an
   `Item`, and writing an offer with its checks.
2. `src/answers.ts`: reading an answer, and which one counts for each
   person. `src/offers.ts`: `offerState`, which answers and replies belong
   to an offer, and whether its author reads the user.
3. `src/verbs/offer.ts` and `src/verbs/answer.ts`, `src/cli.ts`,
   `app/api.ts`: `offer create`, `edit` and `list`, `answer create` and
   `remove`, with their routes.
4. `item edit` keeps the headers of an offer.
5. `src/feed.ts`, `src/views.ts`: `offers` in the feed and out of the threads.
6. `useOffers.ts` and `Offers.tsx`: the list, the filters, the card, the
   switch, and the interest.
7. "Message": opening a chat from another page with words in the box, in
   `usePage.ts` and the page of messages.
8. `usePostOffer.ts` and `PostOffer.tsx`: the box to write one.
9. `usePage.ts`, `App.tsx`: the tab, and the tab with a kind or a tag.
10. `style.css`: the card and the label of a state.
11. A scenario in `docs/walkthrough.md` and in the script: Phil offers to
    lend a bread tin, Brian messages Phil from the offer, Phil switches it to
    "Not available", and facetcounter-test sees that. Phil offers to teach
    shaping a loaf, and Brian shows interest.
12. `src/search.ts`, `app/web/usePlace.ts`: a search finds an offer, as
    the kind `offer`, by its title, its text, its tags and its author. A
    reply under an offer is found as a reply. `placeOf` knows where an
    offer lives, so a link to one opens the "Offers" tab at it, and the
    link finder lists offers.

## Tests

1. `readItem` and the feed: an offer is in `offers` and in no thread. With a
   `ref`, no title or no `offer`, it is an ordinary post in the threads.
   A kind the reader does not know is an offer.
2. `offerState`: each row of the table. An `until` in the past, at the
   clock's own moment and in the future. `available: maybe` and an `until`
   that is not a time are ignored, and the item is still an offer. An offer
   that is not available and past its `until` is `ended`.
3. `offer create`: each refusal, with exit 2, and that nothing is written.
4. `offer edit`: each option writes the next version with the other headers
   kept, `--until none` takes the last day off, and each refusal.
5. `item edit` on an offer keeps its four headers and changes the title.
6. An answer of `interested` on a `teach` counts once for each person and is
   marked when it is yours. One on a `lend`, one whose body is `yes` or
   another word, one with two `ref` headers and a 👍 on a `teach` are in no
   list and are not replies. Of two answers by one person the later counts.
   A reply is in the offer's thread.
7. `answer create` writes one item, and a second call writes its next
   version. `answer remove` deletes it. Each refusal, with exit 2.
8. Whether the author reads the user: yes when the profile lists them, no
   when it does not, and no when the profile is missing.
9. An older version in a connection's copy shows the state of that version,
   and the newer one after a fetch.
10. The tab: the cards, the state on each, and the switch only on your own.
   "Interested" only on a `help` and a `teach`, its name in each
   state, and pressing it. A kind filters, a tag filters, and both with a
   connection. "Show ended" shows what has ended. The tab in the
   accessibility test.
11. "Message": it opens the chat with the author with the title in the box,
    for a chat that exists and for one that does not, and sends nothing. It
    cannot be pressed, and says why, when the author does not read the user.
12. The box: no title is refused, and a last day in the past is refused, with
    the message beside the field.
13. Search: an offer is found by a word of its title and by one of its text,
    with the kind `offer`, and `--kind offer` gives only offers. A reply to
    an offer is found as a reply. Without the offers nothing of them is
    found. A link to an offer, and a result that is pressed, open the
    "Offers" tab with that offer shown, also one that has ended. The link
    finder lists an offer.

## Docs and skills

1. README: "Offers" under "The idea" is written. Add the commands, and the
   tab to "The local app". Take "The app does not have offers yet" out.
2. `docs/format.md`: "Offers" and the rows of the header table are written.
3. `docs/walkthrough.md` and `docs/accessibility.md`: the scenario, and
   writing an offer and switching it with the keyboard alone.
4. The content skill, for a kind of content whose state is in its latest
   version. The app skill, for the new tab and for opening a chat from
   another page. The verbs skill, if `answer` needs a line as a thing that
   two kinds of content share.
5. `site/verbs.ts`, for the new verbs.

## Done when

1. Phil writes a `lend` titled "A bread tin, two pound" and publishes. Brian
   fetches, sees it in "Offers" and not in "Posts", presses "Message Phil"
   and sends a message from the chat that opens.
2. Phil switches the offer off. facetcounter-test fetches and sees "Not
   available". Phil switches it on, and it shows as available again.
3. Phil writes a `teach`. Brian presses "Interested", and Phil fetches and
   sees "1 interested: brian".
4. `nntp2 offer list --kind lend` shows the tin and its state.
5. `npm run check` passes.

## Result

Built as planned, with these differences.

1. Reading an answer is in `src/answer.ts`, and not in `src/answers.ts`: a
   file of that name counts how often two people answer each other. The rules
   of an offer are in `src/offers.ts`, which the writer, the reader, the verbs
   and the page share.
2. The box opens the chat through an address, `#/messages/about/<offer>`,
   which the page of messages takes away once it has read it. The words go in
   with `app/web/useStart.ts`. A message that is being written to someone else
   stays as it is, and the page says so, or it would go to the wrong person.
3. An offer that has a last day says it while it can be had too: "Available,
   until" and the day.
4. An offer shows also when a filter or its end would hide it, if a link or a
   search opened it or a reply under it.
5. A tag finds an offer by the tags of its replies too, as for a thread, in the
   app and in `offer list --tag`.
6. `item edit` takes an empty text, and only for an offer, whose title is
   enough.
7. An offer can be marked as trustworthy with `trustmark create`, and its
   card says who did. The tab has no button to mark one.
8. An offer by a ghost is not shown, and interest by one is not counted, as
   with photos.
9. Scenario 45 is in `docs/walkthrough.md` and `scripts/walkthrough.ts`. It
   was not run, because `npm run walkthrough` publishes to GitHub.

Left for later: [wants](../todo/wants.md), for asking for something you need,
and [private-offers](../todo/private-offers.md), for an offer that only some
people can read.
