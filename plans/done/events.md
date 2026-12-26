# Events

## Goal

A user can publish an event with a title, a time and words, and the people
who read them answer yes, no or maybe. Events are in a tab of their own,
soonest first. The author can call one off, and everyone who answered sees
that it is cancelled.

## Design

"Events" in the [README](../../README.md#events) says what an event is to the
user. "Events" and "Answers" in the [format](../../docs/format.md#events) have
the headers and the rules for writers and readers. This plan has what our own
tool and app do.

It waits for [offers](offers.md), which builds the answer: the item, how a
reader picks the one that counts for each person, and the verbs
`answer create` and `answer remove`. This plan adds three words to them.

### What was decided

1. An event is an ordinary post with `feed: events` and `when`, so nothing
   needs a new `nntp2` version or a changeset. An app that has not updated
   shows it as a post.
2. Events show only in the "Events" tab, and not among the posts.
3. The answer is yes, no or maybe: an answer item with that word, and not an
   emoji. A user has one answer to an event and can change it.
4. A date is not moved. The author cancels the event and writes another, so
   nobody is counted as coming to a date they did not answer. Nothing says
   who answered before a change, because there is no change.
5. A cancelled event stays in the list, marked, until its date has passed.
6. Nothing limits how many answer yes. An author with room for six says so
   in the words.
7. The place is words in the body. A time zone is never published: the
   author types a time in the app in their own zone, and each reader sees it
   in theirs.
8. An event is public here. One for a list of people is
   [private-events](../todo/private-events.md).
9. A command refuses a time typed with no time zone, because the zone of the
   computer is not always that of the user, and nothing would show the
   mistake before the event is signed. The user decided this on 2026-12-25 for
   every command that takes a time: `event create` and `item edit` here,
   `offer create` and `offer edit`, which refuse one already, and
   `motion create --closes`, which this plan changes. The app sends the exact
   moment, so nothing changes there.

### What an event is

1. A title of at most 100 characters, a `when`, an optional `ends`, and a
   body in Markdown as a post has, which may be empty.
2. Up to four images, and tags found in the body by `tagsIn`, as on any post.
3. The states, worked out by `eventState` in `src/events.ts` from the latest
   version and a clock that is handed to it:

| State       | When                                               | The app says |
|-------------|----------------------------------------------------|--------------|
| `coming`    | Neither of the others                              | Nothing      |
| `cancelled` | `cancelled: yes`, and not `past`                   | "Cancelled"  |
| `past`      | `ends`, or `when` with no `ends`, is before the clock | "Past"    |

4. An event that has started and has an `ends` still to come is `coming`.

### The verbs

Follow the [verbs skill](../../.claude/skills/verbs/SKILL.md) for the names.
The thing is `event`.

1. `event create --title <t> --when <time> [--ends <time>] [-m <text>]
   [--image <file>]...` writes an event. It refuses a title that is empty or
   over 100 characters, a `when` that is not after now, and an `ends` that
   is not after `when`. It refuses a time with no zone. One with an offset,
   such as `+02:00`, is written in UTC.
2. `event cancel <content>` writes the next version with `cancelled: yes`.
   It refuses an event that is not yours, one that is cancelled, and one
   that is past. Nothing takes a cancellation back: the author writes
   another event.
3. `item edit` on an event changes the title, the text, the images and
   `ends`, and keeps `feed`, `when` and `cancelled`. It has no option for
   `when`. `item remove` works as on any post.
4. `event list [--tag <tag>] [--past]` lists the events, soonest first: the
   time, the title, who, the state and how many answered each way.
5. `answer create <ref> <yes | no | maybe>` now works on an event that the
   user has a copy of and that is `coming`. It refuses `interested` on an
   event, and these three on an offer. Unlike an offer, your own event can
   be answered: the host may say they are coming.

### The feed

1. `Feed` gets `events`: each with its item, its times, its state, its tags,
   its replies as a thread, whether the author reads the user, and the
   people who answered `yes`, `maybe` and `no`, with the user's own answer.
2. The threads of `Feed` no longer have events. A reaction to an event is in
   neither list.
3. The order is by `when`, soonest first, and by `created` between two at
   one time. Events that are past are not in `events` unless they are asked
   for, and then they are latest first.
4. `feed show` gets no option for events. `event list` is the command.

### The tab

1. "Events" is the sixth tab, after "Offers", at `#/events`.
2. At its top is the box to write one: "Title", "Starts", with a date and a
   time, "Ends (optional)", the text, "Add images" and "Publish event".
   Under "Starts" it says which time zone the times are in.
3. Each event is a card: the date and the time, as "Saturday 9 January,
   10:00 to 12:00", the title, the author, the text and the images. The
   replies are under it, with the box to reply.
4. Under the text are three buttons, "Yes", "Maybe" and "No", of which the
   one you chose is pressed. Pressing it again takes the answer back. Beside
   them is "Yes: Brian and Phil. Maybe: facetcounter-test. No: nobody."
5. When the author does not read the user, under the buttons is "Phil does
   not read you, and will not see your answer." On your own event it says
   "You see only the answers of people you read."
6. A cancelled event has "Cancelled" over its title, which is struck
   through. Its answers still show, and its buttons cannot be pressed.
7. On someone else's event is "Message Phil", as on an offer.
8. On your own event are "Cancel event", "Edit" and "Remove". "Cancel event"
   asks first, and says that the event stays in the list as cancelled, and
   that removing it instead would tell nobody.
9. A tag is a link to `#/events/tag/<tag>`. Choosing a connection at the
   side shows only their events. "Show past" under the list shows those too.
10. The tab has no colours of its own. It uses the theme, as the posts do.

### Left out

1. Dates of a `teach` offer: [scheduled-offers](../ready/scheduled-offers.md).
2. An event for a list of people:
   [private-events](../todo/private-events.md).
3. A limit on how many can come, and a list of who is waiting.
4. Moving a date, and an event that repeats.
5. A calendar file to download, and a reminder.
6. A place as anything but words.

## Steps

1. `src/item.ts`, `src/own/items.ts`: `when`, `ends` and `cancelled` on an
   `Item`, and writing an event with its checks.
2. `src/events.ts`: `eventState`, the order, and which answers and replies
   belong to an event. `countingAnswers` in `src/answer.ts` is given the
   three words for an event. The answer it picks may hold a word we do not
   know, and is then in none of the three lists.
3. `src/verbs/event.ts`, `src/cli.ts`, `app/api.ts`: `event create`, `cancel`
   and `list`, with their routes. `answer create` for the three words.
4. `item edit` keeps the headers of an event, and changes `ends`.
5. `src/feed.ts`, `src/views.ts`: `events` in the feed and out of the threads.
6. `useEvents.ts` and `Events.tsx`: the list, the card, the three buttons
   and who answered.
7. `usePostEvent.ts` and `PostEvent.tsx`: the box to write one.
8. `usePage.ts`, `App.tsx`: the tab, and the tab with a tag.
9. `style.css`: the card, the date, and a cancelled event.
10. A scenario in `docs/walkthrough.md` and in the script: Phil publishes a
    bake sale for a Saturday, Brian answers yes and facetcounter-test maybe,
    Brian changes to no, and Phil cancels it.
11. `src/verbs/motion.ts`: `motion create` refuses a `--closes` with no zone,
    by the check that the offers and the events use, in `src/verbs/input.ts`.
12. `src/search.ts`, `app/web/usePlace.ts`: a search finds an event, as
    the kind `event`, by its title, its text, its tags and its author. A
    reply under an event is found as a reply. `placeOf` knows where an
    event lives, so a link to one opens the "Events" tab at it, and the
    link finder lists events.

## Tests

1. `readItem` and the feed: an event is in `events` and in no thread. With
   no title or no `when`, it is an ordinary post in the threads. An `ends`
   before its `when` and a `cancelled` that is not `yes` are ignored, and
   the item is still an event.
2. `eventState`: each row of the table. `past` after `when` with no `ends`,
   `coming` between `when` and `ends`, `past` after `ends`. A cancelled
   event is `past` once its date has gone.
3. The order: soonest first, two at one time by `created`, and a past one
   only when asked for.
4. A time written with an offset of `+02:00` is the same moment as its UTC
   form, in the state and in the order.
5. `event create`: each refusal, with exit 2, and that nothing is written.
   A time with no zone is one of the refusals, for `--when` and for `--ends`.
   One with an offset is written in UTC.
6. `event cancel`: it writes the next version with the other headers kept,
   and each refusal. `item edit` on an event keeps `when` and `cancelled`.
7. Answers: `yes`, `maybe` and `no` each count once for a person. A change
   from yes to no is one item with two versions, and only no counts.
   `interested` on an event and `yes` on an offer are in no list. An answer
   to a cancelled or a past event is refused by the verb, and one that
   another tool wrote is still shown.
8. An answer given before the event was cancelled still shows after.
9. The tab: the cards, the three buttons and their pressed state, pressing
   one, pressing it again, and who answered. A cancelled event shows as
   one and its buttons cannot be pressed. "Cancel event" only on your own. A
   tag filters, "Show past" shows what is past, and the tab is in the
   accessibility test.
10. The box: no title, no start, a start in the past and an end before the
    start are each refused, with the message beside the field.
11. Search: an event is found by a word of its title and by one of its text,
    with the kind `event`, and `--kind event` gives only events. A reply to
    an event is found as a reply. Without the events nothing of them is
    found. A link to an event, and a result that is pressed, open the
    "Events" tab with that event shown, also one that is past. The link
    finder lists an event.
12. `motion create`: a `--closes` with no zone is refused, with exit 2, and
    nothing is written.

## Docs and skills

1. README: "Events" under "The idea" is written. Add the commands, and the
   tab to "The local app". Take "The app does not have events yet" out. Say
   of `--closes` that it needs its zone.
2. `docs/format.md`: "Events", "Answers" and the rows of the header table
   are written.
3. `docs/walkthrough.md` and `docs/accessibility.md`: the scenario, and
   answering an event with the keyboard alone.
4. The timestamps skill, for a time that the user types and that is yet to
   come. The content skill and the app skill, for the new kind and its tab.
5. `site/verbs.ts`, for the new verbs.

## Done when

1. Phil publishes "Bake sale" for a Saturday at ten. Brian fetches, sees it
   in "Events" and not in "Posts", and presses "Yes". Phil fetches and sees
   "Yes: brian".
2. Brian presses "No", and Phil then sees him under "No" only.
3. Phil cancels it. facetcounter-test fetches and sees "Cancelled", with
   Brian's answer still there.
4. `nntp2 event list` shows it with its time and its state.
5. `npm run check` passes.

## Result

Built as planned, with these differences.

1. `events` in the feed has the past ones too, after those to come, as
   `offers` has those that have ended. A link and a search could not open one
   otherwise. The page and `event list` leave them out until they are asked for.
2. `item edit` changes the end of an event with `--ends`, and `none` takes it
   off. With `--ends` and no text, the text stays. It works on a cancelled event
   too. On a past one it changes only the title and the words: a later end would
   bring the event back, with its old answers. The user decided this.
3. An event with a `ref` is an ordinary reply until
   [scheduled-offers](../ready/scheduled-offers.md) is built. `item edit` refuses
   one until then, because its next version would lose the headers of the
   event. The user decided this too.
4. `event cancel` on an event that is cancelled or past exits with 1 and not
   2, because what is wrong is the state of the event and not the command.
5. "Starts" is one box for the date and the time, and the edit of an event has
   one for its end. The date and time of a card are written by the formatter of
   the browser, so the words between the two times are those of its language.
6. A person with no name who answered is counted: "No: 1 with no name."
7. A trust mark on an event covers its title and text, and not its times or
   that it is cancelled. The tab has no button to make one, as with offers.
8. Beside the plan: "Message" on an offer and on an event is one piece,
   `app/web/MessageAuthor.tsx`, and `offerHasTag` in `src/feed.ts` is now
   `isUnderTag`, for both. The times of a `datetime-local` box are in
   `app/web/localTime.ts`, which the form of a vote uses too.
9. Scenario 46 is in `docs/walkthrough.md` and `scripts/walkthrough.ts`. It
   was not run, because `npm run walkthrough` publishes to GitHub.

The rules are in `src/events.ts`, the verbs in `src/verbs/event.ts`, and the
tab in `app/web/Events.tsx` and `app/web/PostEvent.tsx`. Nothing was left that
has no plan yet: dates of an offer are in
[scheduled-offers](../ready/scheduled-offers.md), and an event for a list of
people is in [private-events](../todo/private-events.md).
