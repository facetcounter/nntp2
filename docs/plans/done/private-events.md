# Private events

## Goal

An event can be for a list of people that its author chooses. Only they can
read it, only they are asked, and only they see who is coming. It is what an
invitation is, and the list is also the limit on how many can come.

## Design

"Events", "Answers", "Private items" and "Messages" in the
[format](../../format.md) say what each of these is today. "The format"
below has what changes there. The format and the README change in the pull
request that builds this, because they describe what is built.

No new kind of encryption, key or label is added. A private event, and an
answer or a reply to one, is sealed as every private item is.

### Decided

The user decided these. 4 to 12 are from 2026-12-27.

1. The list is fixed when the event is written, as the people of a group of
   [messages](group-messages.md) are. Another list is another event.
2. The answers are private too, for the same people.
3. Everyone on the list sees the answers of everyone else on it, also of
   those they do not follow, as in a group.
4. A private event is a private item whose inner item is an event, with
   `member` lines as a message has. It is no kind of message. An app that has
   not updated then shows it as a private post, and the rules, the state and
   the tab of an event stay as they are.
5. The author can invite only people they follow who follow them back, as for
   a [vote](group-votes.md). This holds also when there is a group with
   exactly these people. To a person, events and votes then work alike.
6. It shows among the events only, with a line that says who it is for.
7. The page of a group has "New event", which opens the box for an event with
   those people of the group ticked whom the user can invite.
8. Everyone invited learns who else is, and where each of them publishes. The
   app says so before the event is signed. Decision 3 needs it: an answer is in
   the repository of whoever gave it.
9. A private event can have images, which [private-images](private-images.md)
   built for posts.
10. An event of an offer is always public, as now. `private-offers` decides
    what an offer for a list of people does with its events.
11. When the app lacks the encryption key of someone invited, an answer goes to
    the others, and the app names who was left out. A private vote is refused
    there, because it cannot be given again and has to reach every voter. An
    answer can be given again, and one person whose host is gone should not stop
    the others from answering.
12. Replies by people invited whom the user does not follow show under the
    event, named as in a group.
13. Votes and events do not get one module for both. Each keeps its own, and
    they share the functions named below.

### Words

1. The **people** of a private event are its author and everyone in its `to`.
2. A **stranger** here is one of them who is neither the user nor a connection
   of the user.

### The format

The inner item of a private event:

```
nntp2: 1
type: text/markdown
title: Shaping a loaf
feed: events
when: 2027-01-09T18:00:00Z
ends: 2027-01-09T20:00:00Z
member: key=<public key> location=https://github.com/philLapsley/philLapsley-nntp2.git
member: key=<public key> location=https://github.com/brianKantor/brianKantor-nntp2.git
to: <public key>

At my place. Bring an apron.
```

1. "Private items": the table of inner headers gets `feed`, `when`, `ends` and
   `cancelled`, as for an event, and `member` is "in a message or an event".
2. "Events", rules for writers. Rule 6 becomes: an event can be a private
   item. It then has at least one `to`, and one `member` for its author and
   one for each `to`, and for nobody else, each as in a message. It has no
   `ref`, so an event of an offer is never private. Every version of it has
   the same people.
3. "Events", rules for readers, three new ones:
   1. A private item with `feed: events` that breaks writers' rule 6 is an
      ordinary private post or reply, and never invalid.
   2. Leave out a private event whose people do not have the user among them,
      as with a message.
   3. A `location` is the author's claim, with the rules that a message has
      for one. Take a private event only from the user or a connection. Leave
      out one by anybody else, or a stranger could choose addresses for the
      user's computer to read.
4. "Events", rule 7 for readers: of a private event, show the answers of all
   its people, also of strangers, and the replies of its people.
5. "Answers", rule 5 becomes: an answer to something public is public, and one
   to a private event is private. A reader treats any other as missing, and so
   an answer to a private event by someone who is not one of its people. A
   writer seals it to all the event's people. When a tool lacks the key of
   one, it can leave them out, and it says so to its user.
6. "Messages" says that `member` is used by events too.

No new value for `nntp2` and no changeset. What was valid stays valid. An app
that has not updated opens a private event and shows it as a private post,
with its title and its words and without its time. It reads no stranger, and
counts no answer.

### Writing one

1. `event create --with <who>...` makes the event private, for the people
   named, each by a name or a public key, as `message create --with` takes
   them. Without `--with` the event is public, as now.
2. Each person has to be a connection of the user who has the user as one, by
   the copy of their profile that is here. `peopleCalled` finds them, and
   `refuseStrangers` refuses anyone else and says what each has to do first. It
   runs every time. Whether a group with these people exists, or was stopped,
   does not matter. `envelopeOf` gives the readers and the `member` lines. It
   refuses when anyone lacks an encryption key or an address that others can
   read, and names them.
3. `--with` needs at least one other person. `--with` and `--offer` together
   are refused.
4. The text is refused when it has a link to an item, as in anything private.
5. Its images are sealed as those of a private post are, with the same limit
   and the same scaling, in `writeOwnPost`.
6. The command prints `PRIVATE_WARNING`, `PRIVATE_IMAGES_NOTE`, because an event
   can have images, and a new `EVENT_PEOPLE_NOTE` before it signs: "Everyone you invite sees who else is invited, who is coming, and
   where each of you publishes. Their computers read the repositories of the
   others, and that tells their hosts."

### Changing one

1. `item edit` and `event cancel` sign the next version for the same people,
   with where each publishes now. They refuse and name whoever cannot be
   reached, as an edit of a message does. `--leave-out` is refused for a
   private event: other people are another event.
2. They do not ask whether each person still follows the user, or the user
   them: the list is fixed, and those people have to hear of a change. For
   someone who is no connection any more, they use the copy that "Reading the
   people" keeps, and for the address the `member` line of the version before
   when there is no copy.
3. A cancellation that is refused leaves the event as it was. The message says
   to fetch and try again, or to write to the others.
4. `item remove` works as on any event.

### Answering and replying

1. `answer create` on a private event writes a private answer. Its readers are
   the event's people but the user. It takes the keys from the profiles of
   connections and of the copies of strangers.
2. Someone with no key at hand is left out and named in `notes`, as
   `sameReaders` does for a reply.
3. Giving the same answer again signs a next version, so that someone who was
   left out can get it after a fetch. The page takes an answer back when its
   button is pressed twice, so there the user presses another answer and then
   the first one.
4. `answer remove` and the states that refuse an answer do not change.
5. `reply create` on a private event, or on a reply under one, takes the keys
   of strangers from their copies too. So does an edit of such a reply.
6. A public answer to a private event is never written: `answer create` has the
   event and decides from it, and refuses one that does not open.

### Reading the people

A new `src/invited.ts` does for events what `src/motions.ts` does for votes. It
says which strangers to read, and what to take from their copies.

1. **Known events.** Those by the user or a connection, with the user among
   their people. Nothing in the copy of a stranger makes an event known.
2. **Whom to read.** The strangers of each known event, until 30 days after it
   is over, which is `READ_FOR`. A cancelled event is read for as long. Their
   copies are kept for the same time. After that the event shows the answers
   of the people the user follows, and says so.
3. **Where.** The address of the copy that is there, else what the `member`
   line of the event says, as for a voter. Of two events that differ, it is the
   one whose first version has the earlier `created`.
4. **What is taken.** From a copy, only its profile, answers to known private
   events, and private replies under them at any depth, which `repliesUnder`
   finds, each by one of the event's people. Nothing else in it goes to the
   feed, and no event.
5. **Stopped groups do not matter here**, as they do not for votes. To stop
   reading a group ends the reading of people known only through it. An event
   that names them is another way to know them.
6. `group pull` reads them, after the people of groups and before voters, the
   soonest event first, and all within `MOST_READ`. `pullMembers` keeps the
   copies that events need. There is no new verb, and the app calls
   `group pull` after `connection pull` already.
7. A person who cannot be read is a warning on the event and never an error.

`Circle` in `src/groups.ts` gets the known events and the copies of their
strangers. `profileOf`, `locationOf`, `peopleOf` and `envelopeOf` then work for
an event with no second version of any.

### The feed

1. An `EventView` of a private event has `invited`: a `PersonView` for each of
   its people but the user, `waiting`, the public keys of those whose answer is
   not here, and `warnings`. A public event has none of the three.
2. `yes`, `maybe` and `no` of a private event count its people, and nobody
   else. In a public one a ghost still does not count.
3. A stranger is named by `personName`, as "philLapsley (as brianKantor
   follows them)", in the answers and over a reply.
4. A reaction to a private event is in no list, as for any event.
5. A search finds a private event as the kind `event`, marked "Private", and
   `--public` leaves it out.
6. `event list` prints who a private event is for, and who has not answered.

### The tab

1. "New event" has the choice "Public" or "Private" that a post has. With
   "Private" it lists the connections, each with a box. One who cannot be
   invited cannot be ticked, and the reason is beside the name, as in "New
   message". Under the list are `PRIVATE_WARNING`, `PRIVATE_IMAGES_NOTE` and
   `EVENT_PEOPLE_NOTE`.
2. "Publish event" cannot be pressed while "Private" is chosen and nobody is
   ticked.
3. The box for a date of an offer has no such choice.
4. The page of a group that is read has "New event". It opens `#/events` with
   "Private" chosen, and ticks the people of the group whom the user can invite.
   A notice names the others, as in "Not everyone in the group can be invited:
   Phil." When nobody in it can be, nobody is ticked. The reason is beside each name in the list, where someone who is no
   connection shows too, as in "New message". The address is
   `#/events/with/<group id>`, and the page takes it out of the address once it
   has read it, as "Message" on an event does. When something is typed in the
   box already, that stays, and a notice says so.
5. A card says who the event is for, from `whoCanRead`. Beside the answers is
   "No answer yet: Phil."
6. In place of "You see only the answers of people you read" and "does not
   read you", the card says "Everyone invited sees your answer." Someone the
   app has no key for is named there.
7. The reply box says that the reply is private, as under a private post.

### What still shows

Anyone can see that the author published something private, when, its size to
the nearest power of two, and how many can read it. The answers can be seen as
small private items that come after it, each for as many people. Nobody else
learns that it is an event, when it is, or who is invited. The README says
this under "Private posts" already, and gets one sentence on the answers.

Each person invited adds about 1 KB to the event and to every answer. With 20
people who all answer, that is about 0.5 MB across their repositories.

### Left out

1. Changing the list of an event, and passing an invitation on.
2. A private event for nobody but its author.
3. A private event of an offer: `private-offers`.
4. Inviting a whole group that has a stranger in it. It can be allowed later
   with a rule for readers.
5. A link to a private event:
   [links-in-private-items](../todo/links-in-private-items.md).
6. Making votes as clear as events: naming a voter whom the user does not
   follow, and saying before a vote is started what the voters learn of each
   other. That is [voter-names](../todo/voter-names.md).
7. A mark on the tab for an answer or a reply by a stranger.
   [tab-update-marks](tab-update-marks.md) goes by the fetches of connections,
   so it marks what connections wrote and nothing else.

## Steps

1. `src/message.ts`: take the check of `member` lines out of `checkMessage`
   into a function that both kinds use.
2. `src/events.ts`: an event with `to` is one when its `member` lines are
   right. `checkEvent` lets a writer make one, and refuses a private event of
   an offer. `offerOfEvent` gives nothing for a private item.
3. `src/item.ts`: write and read `member` on a private event. Wrong lines leave
   `members` out and never throw. `writeItem` takes `readers` for an answer.
4. `src/answer.ts`: `countingAnswers` is given the people of each private
   event, and applies the new rule 5 of "Answers".
5. `src/own/items.ts`: `readers` and `members` in `writeOwnPost`,
   `editOwnItem`, `cancelOwnEvent` and `answer`. `cancelOwnEvent` keeps the
   sealed files and their keys, as `editOwnItem` does.
6. `src/invited.ts` and `src/groups.ts`: known events, whom to read, what to
   take, the larger `Circle`, and what `pullMembers` keeps.
7. `src/verbs/readers.ts`: `sameReaders` takes the keys of strangers from their
   copies.
8. `src/verbs/event.ts`, `answer.ts`, `item.ts`, `group.ts`: as above. Move
   `refuseStrangers` out of `src/verbs/message.ts`, so that both use it, with
   the start of its sentence given: it speaks of a group today.
9. `src/verbs/feed.ts`, `src/feed.ts`, `src/views.ts`, `src/search.ts`: what
   comes from the copies, `invited`, `waiting` and `warnings`, and names.
10. `src/cli.ts`: `--with`, the warnings, and what `event list` prints.
11. `src/privacy.ts`: `EVENT_PEOPLE_NOTE`.
12. `app/web/`: `PostEvent.tsx`, `usePostEvent.ts`, `Events.tsx`,
    `useEvents.ts`, `Group.tsx`, `usePage.ts`. The list of people is that of
    "New message", moved to one place that both use.
13. The format, the README, the skills, the walkthrough and the site, as below.

## Tests

1. A private event is written and read back, with its times and its people.
   Without a `member` for one person, with one too many, with one malformed or
   with no `to`, it is an ordinary private post. `writeItem` refuses each.
2. A private item with `feed: events` and a `ref` is a private reply, and
   `event create` with `--with` and `--offer` is refused.
3. Nothing in the repository, the index or a commit message holds the title,
   the time or a public key of someone invited, but the author's own.
4. An event whose people do not have the user is in no list.
5. `event create --with`: refused, with the reason, for someone who does not
   follow back, for someone the user does not follow, for someone with no key
   and for nobody. It is refused for exactly the people of a group that has a
   stranger in it, and accepted for connections whose group was stopped.
6. An answer to a private event is private, for the same people, and one to a
   public event is public. The reader leaves out a public answer to a private
   event, a private one to a public event, and one by someone not invited.
7. Three people, where Brian and Phil do not follow each other, and both follow
   facetcounter-test and are followed back. facetcounter-test invites both.
   After a fetch Brian sees Phil's answer and Phil's reply, with Phil's name as
   facetcounter-test has it, and no other post of Phil's.
8. A private event found in the copy of a stranger is in no list, and nobody it
   names is read, also when its people are exactly a group that the user reads.
   The strangers of an event by a connection are read, also when the user
   stopped the group with exactly these people.
9. With no copy of Phil, Brian's answer leaves Phil out and says so. After a
   fetch, the same answer again is a new version that Phil can open.
10. Editing and cancelling keep the people, the times, the images and their
    keys. Each is refused, with a name, when one person has no key at hand, and
    works for someone who is no connection any more and has a copy. Answers
    given before still count.
11. Copies of strangers are kept until 30 days after the event is over and are
    deleted then. The event stays, with the answers of connections.
12. Two events and a vote with more strangers than `MOST_READ` read no more than
    that, groups first, then events, and say who was left out.
13. A private event has an image, which Brian gets from `file get` and someone
    who is not invited does not.
14. The feed as the code before this change builds it shows a private event as
    a private post. The test checks it with the rules that code has: an item
    with `to` is no event.
15. The tab: the choice, who can be ticked, the warnings, "New event" on a
    group with only the people ticked who can be invited and the others named,
    a draft that stays, the card with who is invited, who has not answered and
    a warning, and the accessibility test.
16. Search finds a private event as an event, and not with `--public`.

## Docs and skills

1. [format](../../format.md): as "The format" above, and the list of open
   questions there if it still names this.
2. [README](../../../README.md): point 7 of "Events", with who can be invited and
   what they learn; "Private posts", on the answers; `event create`,
   `answer create`, `event list` and `group pull` among the commands; the tab
   and the page of a group under the app.
3. [content skill](../../../.claude/skills/content/SKILL.md): rule 15 of "What
   content is", on when an answer is private; "Private", on the list that stays
   the same.
4. [connections skill](../../../.claude/skills/connections/SKILL.md): a part on
   events after "Votes", and rule 3 of "Groups", on what is taken from a copy.
5. [app](../../../.claude/skills/app/SKILL.md) and
   [verbs](../../../.claude/skills/verbs/SKILL.md) skills, where they speak of
   events or answers.
6. `docs/walkthrough.md` and `scripts/walkthrough.ts`, scenario 50:
   facetcounter-test follows Brian and Phil and is followed back, and invites
   both from the group of the three. Both answer, each sees the other's
   answer, and facetcounter-test cancels it.
   `docs/accessibility.md`: inviting people with the keyboard alone.
7. `site/verbs.ts`: `event create` and `answer create`.
8. [private-offers](../ready/private-offers.md): what was decided here about
   answers and lists.

## Done when

1. facetcounter-test writes "Shaping a loaf" for Brian and Phil, who do not
   follow each other. Each fetches, sees it in "Events" with "Private", and
   answers. After another fetch each sees the other's answer.
2. A fourth identity that follows facetcounter-test sees no event, no answer
   and no count.
3. facetcounter-test cancels it, and both see "Cancelled" with the answers
   still there.
4. `nntp2 event create --with brianKantor --with philLapsley` does the same as
   the box, and `nntp2 event list` shows who has not answered.
5. `npm run check` passes.

## Result

Built as planned, on the branch `private-events`. There is no new value for
`nntp2` and no changeset.

| Part | Files |
|------|-------|
| The rules | `src/message.ts`, `src/events.ts`, `src/item.ts`, `src/answer.ts` |
| Writing | `src/own/items.ts`, `src/verbs/event.ts`, `src/verbs/answer.ts`, `src/verbs/item.ts`, `src/verbs/envelope.ts`, `src/verbs/readers.ts`, `src/verbs/group.ts`, `src/verbs/message.ts`, `src/privacy.ts` |
| Reading the people | `src/invited.ts`, `src/groups.ts` |
| What is under an event | `src/underevents.ts`, `app/web/Thread.tsx`, `app/web/Respond.tsx` |
| The feed | `src/feed.ts`, `src/verbs/feed.ts`, `src/views.ts` |
| The command | `src/cli.ts` |
| The page | `app/web/usePeople.ts`, `app/web/PostEvent.tsx`, `app/web/usePostEvent.ts`, `app/web/Events.tsx`, `app/web/Readers.tsx`, `app/web/Group.tsx`, `app/web/usePage.ts`, `app/web/Own.tsx` |
| Tests | `test/invited.test.ts`, the tests beside the files of the page, and scenario 50 of the walkthrough |

What differs from the plan, or that it left open:

1. What a stranger wrote about an event is taken only while the event is read,
   until 30 days after it is over, also when a group keeps their copy. Everyone
   invited would otherwise see other answers.
2. `invited` in the feed has the author too, for everyone but the author, so
   that "No answer yet" can name them.
3. When something is written in the box already, "New event" on a group leaves
   all of it, also who it is for, and says to publish or empty it first. "New
   message" does the same for a draft.
4. The plan did not say what becomes of a reply under the reply of someone the
   user does not follow, once their copy is gone. It stays under the event, below
   a placeholder. For that a private reply or reaction under an event names the
   event in a `thread` sealed inside, which the format did not allow before.
   `src/underevents.ts` checks it. A reply that names an event that is not here is in no
   list, and one without the header is among the posts. No new format version:
   the first nntp2 with private posts and the one before this both open such a
   reply and ignore the header.
5. `src/search.ts` and `app/web/useEvents.ts` needed no change.
6. `reply create` and `reaction create` refuse whatever is not here, public or
   not: it can have been private, and the answer would be public. A placeholder
   has no "Reply" and no "React".
   This stops four things that people could do before: answering what is under a
   placeholder, a ghost's post on the page of ghosts, a ghost's reply with the
   command, and a `ref` that was not fetched yet. The user decided on 2026-12-28
   that this is right: "those are all good places to block responding". What is left
   of the rule is in [have-the-thing](../ready/have-the-thing.md).
7. Scenario 50 was written and not run with this branch.
