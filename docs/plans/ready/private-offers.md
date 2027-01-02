# Private offers

## Goal

An offer can be for a list of people that its author chooses. Only they can
read it, only they see who is interested, and an offer to teach can have dates
that are for the same people. Some things you would lend to a few people and
not to everyone who reads you.

The user deferred this on 2026-12-27 until after
[version 1](../done/version-1.md). Do not start it before that. The plan is
otherwise complete, and its decisions stand.

## Design

"Offers", "Events", "Answers" and "Private items" in the
[format](../../format.md) say what each of these is, and
[private-events](../done/private-events.md) what a private event is and how it
is written, read and shown. This plan says only what an offer adds. The format
and the README change in the pull request that builds this, because they
describe what is built.

It uses what private-events built: its `member` rules, its private answers,
`src/invited.ts` and the list of people in the page. Its answers and its lists
are as follows, and an offer takes them as they are:

1. `countingAnswers` in `src/answer.ts` is given the people of each private
   event, and undefined for what is public. An offer gives its own there.
2. `usePeople` and `ChoosePeople` in `app/web/` are the list of people.
3. `envelopeOf` in `src/verbs/envelope.ts` takes what it is for, which its
   refusals name.
4. `sameReaders` in `src/verbs/readers.ts` has the keys of strangers from their
   copies, for an answer, a reply and an edit of a reply.
5. What a stranger answered is taken only while they are read for that event,
   also when a group keeps their copy.

Images in private items are built too, so a private offer can have them from
the start.

No new kind of encryption, key or label is added.

### Decided

The user decided these on 2026-12-27.

1. Each event of a private offer to teach is a private event for exactly the
   people of the offer, and shows with the offer, as a public one does. The
   author chooses the people once, and everyone who can read the offer can come.
2. The people on an offer whom the user does not follow are read while the offer
   can be had, and until 30 days after it ended or was switched to "Not
   available". An event is over some day, and an offer can stand for years.

### Taken from private-events

The user decided these for events on 2026-12-27, and on the same day that they
hold for offers unchanged, also 1 and 7, which fit an offer less closely.

1. The list is fixed when the offer is written. Another list is another offer.
2. Interest is private too, and everyone on the list sees who is interested,
   also of those they do not follow.
3. A private offer is a private item whose inner item is an offer, with
   `member` lines. An app that has not updated shows it as a private post.
4. The author can choose only people they follow who follow them back.
5. It shows among the offers only, with a line that says who it is for.
6. The page of a group has "New offer", beside "New event".
7. Everyone on the list learns who else is, and where each of them publishes.
   The app says so before the offer is signed. This holds for all four kinds,
   so that there is one rule: a thing to give or to lend gathers no interest,
   but people reply to it.
8. When the app lacks the encryption key of someone on the list, an answer goes
   to the others, and the app names who was left out.
9. Replies by people on the list whom the user does not follow show under the
   offer, named as in a group.

### Words

1. The **people** of a private offer are its author and everyone in its `to`.
2. A **stranger** is one of them who is neither the user nor a connection of
   the user.

### The format

The inner item of a private offer:

```
nntp2: 1
type: text/markdown
title: Shaping a loaf
feed: offers
offer: teach
member: key=<public key> location=https://github.com/philLapsley/philLapsley-nntp2.git
member: key=<public key> location=https://github.com/brianKantor/brianKantor-nntp2.git
to: <public key>

At my place, for one or two of you at a time.
```

The inner item of an event of it, which has the same people:

```
nntp2: 1
type: text/markdown
title: Shaping a loaf
ref: <public key>/<contentid of the offer>
feed: events
when: 2027-01-09T18:00:00Z
member: key=<public key> location=https://github.com/philLapsley/philLapsley-nntp2.git
member: key=<public key> location=https://github.com/brianKantor/brianKantor-nntp2.git
to: <public key>

Bring an apron.
```

1. "Private items": the table of inner headers gets `offer`, `available` and
   `until`, as for an offer, and `member` is in a message, an event or an offer.
2. "Offers", rules for writers. Rule 1 loses "It is never a private item". A
   new rule: an offer can be a private item. It then has at least one `to`, and
   one `member` for its author and one for each `to`, and for nobody else, each
   as in a message. Every version of it has the same people.
3. "Offers", rules for readers, the same three that a private event has:
   1. A private item with `feed: offers` that breaks that rule is an ordinary
      private post, and never invalid.
   2. Leave out a private offer whose people do not have the user among them.
   3. Take a private offer only from the user or a connection. A `location` in
      it is its author's claim, as in a message.
4. "Offers", rules 6 and 7 for readers: of a private offer, show the interest
   and the replies of all its people, also of strangers.
5. "Offers" loses its last line, "An offer is public, with who is interested in
   it."
6. "Events": an event of an offer is public when the offer is, and private when
   the offer is, with the same people. A private one has the one `ref` to the
   offer and no `thread`, as no private item has one. It starts a thread of its
   own all the same. This replaces what private-events writes there, that a
   private event has no `ref`.
7. "Events", rules for readers: when the offer is here and is public, or has
   other people, a private event that names it is an ordinary private reply. So
   is a public event that names a private offer an ordinary reply. When the
   offer is not here, a private event that names one is an event on its own,
   and the reader says that it is part of an offer that is not here, as for a
   public one.
8. "Answers", rule 5: an answer to a private offer is private, as one to a
   private event is, sealed to all the people of the offer.
9. "Messages" says that `member` is used by offers too.

No new value for `nntp2` and no changeset. What was valid stays valid. An app
from before this change shows a private offer as a private post, with its title
and its words and without its kind or its state. It shows a private event of
one as a private reply under that post. It counts no interest and reads no
stranger. An author who edits their own private offer with such an app makes it
a private post, because its tool drops a `feed` whose rules the item seems to
break. Nobody else's copy can do that, and an app behind the current release is
not supported.

### Writing one

1. `offer create <kind> --with <who>...` makes the offer private, for the
   people named, each by a name or a public key. Without `--with` it is public,
   as now. All four kinds can be private.
2. Who can be named, the refusals, and the keys and `member` lines are those of
   `event create --with`: `peopleCalled`, `refuseStrangers` and `envelopeOf`.
   `--with` needs at least one other person.
3. Its text can have a link to any item, as that of a private event can, and
   `refuseLinks` gets its readers. Its images are sealed as those of a private post are.
4. The command prints `PRIVATE_WARNING`, `PRIVATE_IMAGES_NOTE` and a new
   `OFFER_PEOPLE_NOTE` before it signs: "Everyone you choose sees who else can read this offer, who is
   interested, and where each of you publishes. Their computers read the
   repositories of the others, and that tells their hosts."

### Changing one

1. `offer edit` and `item edit` sign the next version for the same people, with
   where each publishes now, and keep the sealed images and their keys. They do
   not ask again who follows whom.
2. They are refused, with a name, when the key of someone on the list is not at
   hand. The switch "Available" then stays as it was, and the page says why. The
   message says to fetch and try again, or to remove the offer and write it
   again for the others. `--leave-out` is refused.
3. A public offer cannot be made private, or a private one public. That is
   another offer.
4. `item remove` works as on any offer, with the same question about events to
   come.

### Events of one

1. `event create --offer <content>` on a private offer writes a private event
   for the people of the offer. The rest is as for a public offer: it has to be
   the user's own, to teach, available and not ended, and gives its title when
   the user gives none.
2. The people come from the offer, so `--with` and `--offer` together stay
   refused. It does not ask whether each person still follows the user. It is
   refused, with a name, when the key of one is not at hand.
3. It prints `PRIVATE_WARNING`, `PRIVATE_IMAGES_NOTE` and `EVENT_PEOPLE_NOTE`
   first.
4. After that it is a private event as any other: answers, replies, cancelling,
   and whom to read are as private-events has them. Its strangers are read
   until 30 days after it is over, also when the offer has ended.

### Interest and replies

1. `answer create <ref> interested` on a private offer to help or to teach
   writes a private answer for the people of the offer, with the keys of
   strangers from their copies. Someone with no key at hand is left out and
   named in `notes`.
2. To give the same answer again signs a next version, for someone who was left
   out before. In the page "Interested" is pressed twice for that, which takes
   it back and gives it anew.
3. `reply create` on a private offer, or on a reply under one, takes the keys
   of strangers from their copies too, and so does an edit of such a reply.
4. "Message" on a private offer opens the chat with its author, as on any
   offer, with a link whose words are "A private offer by …" and never the title: the user
   can choose other people for the message. Who gets a
   thing is settled there, and nobody else on the list learns it.
5. A trust mark on a private offer is private to the same people, as on any
   private item. Only those of the user and of connections show, as now.

### Reading the people

`src/invited.ts` does this for private offers as it does for private events.

1. **Known offers.** Those by the user or a connection, with the user among
   their people. Nothing in the copy of a stranger makes an offer known.
2. **Whom to read.** The strangers of each known offer that can be had, by
   `offerState`, and of any other until 30 days, `READ_FOR`, after it stopped.
   It stopped at its `until`, or when the version that has `available: no` was
   made, whichever is earlier. An offer that can be had again is read again.
3. **The user's own offers** are read as long as they are there. Someone on the
   list whom the user no longer follows is then a stranger, and the next version
   needs their key. Otherwise an offer that was lent out for two months could
   not be switched back.
4. **What is taken.** From a copy, only its profile, answers to known private
   offers, and private replies under them at any depth, each by one of the
   offer's people. No offer and no event.
5. **Where.** As for an event. Of two items that give one person two
   addresses, events and offers alike, the one whose first version has the
   earlier `created` says it.
6. `group pull` reads them last, after groups, events and voters, the offer
   whose first version is latest first, all within `MOST_READ`. A vote that is
   missed can change a count, and interest that is missed cannot. `pullMembers`
   keeps the copies that offers need.
7. A person who cannot be read is a warning on the offer and never an error.
   When strangers are not read any more, the offer shows the interest of the
   people the user follows, and says so.

### The feed

1. An `OfferView` of a private offer has `people`, a `PersonView` for each of
   its people but the user, and `warnings`. A public offer has neither. There is
   no `waiting`: an offer does not ask everyone for an answer.
2. `interested` of a private offer counts its people and nobody else, and names
   a stranger by `personName`.
3. `dates` of a private offer has its private events. `offer` of a private event
   has the title of the offer, as now.
4. A search finds a private offer as the kind `offer`, marked "Private", and
   `--public` leaves it out. `offer list` prints who one is for.

### The tab

1. "New offer" has the choice "Public" or "Private", and with "Private" the list
   of people that "New event" has, with the reason beside each who cannot be
   chosen. Under it are `PRIVATE_WARNING`, `PRIVATE_IMAGES_NOTE` and
   `OFFER_PEOPLE_NOTE`. "Offer" cannot be pressed while nobody is ticked. The link finder has `isPrivate`.
2. The page of a group that is read has "New offer" beside "New event". It opens
   `#/offers/with/<group id>` with "Private" chosen and the people ticked who
   can be, and names the others. The rest is as for "New event": the page takes
   the group out of the address, and something typed already stays.
3. A card says who the offer is for, from `whoCanRead`.
4. Under "Interested" the card says "Everyone who can read this offer sees who
   is interested", in place of "You see only the people you read" and "does not
   read you". Someone the app has no key for is named there.
5. "Add a date" on a private offer says "For the same people as the offer", with
   the two notes of a private event, and has no choice of people. Its link finder has
   `isPrivate`.
6. The reply box says that the reply is private.

### What still shows

What private-events says of an event holds: anyone sees that the author
published something private, when, its size to the nearest power of two and for
how many. Answers, replies and dates are more private items for as many people.
Each switch of "Available" is one more version, so anyone can see that something
private changed, and when, and not what. The README gets a sentence on that.

Each person adds about 1 KB to every version, and to every answer.

### Left out

1. Changing the list of an offer.
2. A private offer for nobody but its author.
3. An event for only some of the people of an offer. The author writes a private
   event on its own for that.
4. Saying in the offer who has the thing.
5. A mark on the tab for interest or a reply by a stranger, as for events.

## Steps

1. `src/offers.ts`: an offer with `to` is one when its `member` lines are right,
   by the check that events and messages share. `checkOffer` lets a writer make
   one.
2. `src/events.ts`: `namesOwnOffer` and `offerOfEvent` take a private event with
   the `ref` and no `thread`. `isAnyEvent` compares its people with those of the
   offer when the offer is here. `checkEvent` lets a writer make one.
3. `src/item.ts`: write and read `member`, `offer`, `available` and `until` on a
   private offer, and `ref` on a private event. Wrong lines leave `members` out
   and never throw.
4. `src/answer.ts`: `countingAnswers` is given the people of each private offer
   too.
5. `src/own/items.ts`: `readers` and `members` in `writeOwnPost` for an offer
   and for an event of one, in `editOwnItem` and in `editOwnOffer`, which keeps
   the sealed files and their keys.
6. `src/invited.ts`, `src/groups.ts`: known offers, whom to read and until when,
   what to take, the order, and what `pullMembers` keeps.
7. `src/verbs/offer.ts`, `event.ts`, `answer.ts`, `item.ts`, `readers.ts`: as
   above. `refuseStrangers` is given the start of its sentence.
8. `src/feed.ts`, `src/verbs/feed.ts`, `src/views.ts`, `src/search.ts`:
   `people`, `warnings`, the counts, the names and the dates.
9. `src/cli.ts`: `--with` on `offer create`, the notes, and what `offer list`
   prints. `src/privacy.ts`: `OFFER_PEOPLE_NOTE`.
10. `app/web/`: `PostOffer.tsx`, `usePostOffer.ts`, `Offers.tsx`, `useOffers.ts`,
    `Dates.tsx`, `usePostEvent.ts`, `Group.tsx`, `usePage.ts`.
11. The format, the README, the skills, the walkthrough and the site, as below,
    in the same pull request.

## Tests

1. A private offer of each kind is written and read back, with its state and its
   people. Without a `member` for one person, with one too many, with one
   malformed or with no `to`, it is an ordinary private post. `writeItem`
   refuses each.
2. Nothing in the repository, the index or a commit message holds the title, the
   kind, the state or a public key of someone on the list, but the author's own.
3. `offer create --with` is refused, with the reason, for someone who does not
   follow back, someone the user does not follow, someone with no key, and
   nobody. An offer whose people do not have the user is in no list.
4. Interest in a private offer is private, for the same people. The reader
   leaves out a public answer to a private offer, a private one to a public
   offer, and one by someone who is not on the list. A private offer to lend
   takes no answer.
5. Three people, where Brian and Phil do not follow each other, and both follow
   facetcounter-test and are followed back. facetcounter-test offers both a
   lesson. After a fetch Brian sees that Phil is interested, and Phil's reply,
   with Phil's name as facetcounter-test has it, and no other post of Phil's.
6. With no copy of Phil, Brian's interest leaves Phil out and says so.
7. `offer edit` and `item edit` keep the people, the kind, the images and their
   keys. Each is refused, with a name, when one person has no key at hand, and
   works for someone who is no connection any more and has a copy.
8. An event of a private offer is private, for the people of the offer, has a
   `ref` and no `thread`, and is in `dates` and among the events. A reply to it
   is under the event and not under the offer. `event create` with `--with` and
   `--offer` is refused.
9. A private event that names a public offer, or a private offer with other
   people, is a private reply. A public event that names a private offer is a
   reply. One whose offer is not here is an event, and says so.
10. The strangers of an offer that can be had are read. Those of one that ended
    or was switched off are read for 30 days and their copies are deleted then,
    and read again when it can be had again. Those of the user's own offer are
    read as long as it is there, and the switch still works after two months.
11. Groups, events, votes and offers with more strangers than `MOST_READ` read
    no more than that, offers last, and say who was left out.
12. A private offer found in the copy of a stranger is in no list, and nobody it
    names is read.
13. A private offer has an image, which Brian gets from `file get` and someone
    who is not on the list does not.
14. By the rules from before this change, a private offer is a private post and
    a private event of one is a private reply under it.
15. The tab: the choice, who can be ticked, the notes, "New offer" on a group, a
    draft that stays, the card with who it is for and with a warning, "Available"
    refused with its reason, "Add a date", and the accessibility test.
16. Search finds a private offer as an offer, and not with `--public`.

## Docs and skills

1. [format](../../format.md): as "The format" above.
2. [README](../../../README.md): point 8 of "Offers", and point 6 on dates; point 7
   of "Events", on an event of a private offer; "Private posts", on a version
   for each switch; `offer create`, `event create`, `answer create`,
   `offer list` and `group pull` among the commands; the tab and the page of a
   group under the app.
3. [content skill](../../../.claude/skills/content/SKILL.md): rules 8, 15 and 16 of
   "What content is", on a private event of an offer, which has no `thread`, and
   on when an answer is private.
4. [connections skill](../../../.claude/skills/connections/SKILL.md): the part on
   events, with offers and how long their people are read.
5. [app](../../../.claude/skills/app/SKILL.md) skill, "Offers" and "Events".
6. `docs/walkthrough.md` and `scripts/walkthrough.ts`, scenario 51, after 50 and
   with the same three people. facetcounter-test offers to lend a tin to Brian
   alone, and Phil sees no offer. facetcounter-test then offers to teach
   "Shaping a loaf" from the group of the three. Brian presses "Interested", and
   Phil sees that. facetcounter-test adds a date, Phil answers "Yes", and Brian
   sees it. `docs/accessibility.md`: choosing the people of an offer with the
   keyboard alone.
7. `site/verbs.ts`: `offer create`, `event create` and `answer create`.

## Done when

1. facetcounter-test offers to teach "Shaping a loaf" to Brian and Phil, who do
   not follow each other. Each fetches and sees it in "Offers" with "Private".
   Brian presses "Interested", and Phil sees that after a fetch.
2. facetcounter-test adds a date. Both see it under the offer and in "Events",
   and each sees the other's answer.
3. A fourth identity that follows facetcounter-test sees no offer, no date and
   no interest.
4. facetcounter-test switches the offer off, and both see "Not available".
5. `nntp2 offer create teach --title "Shaping a loaf" --with brianKantor --with philLapsley`
   does the same as the box.
6. `npm run check` passes.
