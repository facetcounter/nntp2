# Events of an offer to teach

## Goal

Connect an offer to teach with real opportunities to learn. Its author
attaches events to it, as many as they like. The offer shows the ones to come,
people answer yes, no or maybe to each, and one that is past drops out.

## Design

"Offers" and "Events" in the [README](../../README.md#offers) and in the
[format](../../docs/format.md#events) have the rules: an event of an
offer is an event that answers the offer, and no second kind of thing. The card
of the offer calls them dates. This plan has what our own tool and app do.

It waits for [events](events.md), which has the event, its states, its
answers and its card, and through it for [offers](offers.md). This plan joins
the two and adds no header.

### What was decided

1. Only a `teach` offer has events. Help is arranged in a message, and a thing
   to give or to lend has no date.
2. An event of an offer is an event with a `ref` and a `thread` that name the offer, by the
   author of the offer. Someone else's event that names it is an ordinary
   reply.
3. Each event is answered on its own. "Interested" on the offer says nothing
   about any event, and stays.
4. The offer shows only the events that are not past, soonest first. A
   cancelled one shows as cancelled until it has passed.
5. An event takes the title of its offer when the author gives none.
6. An offer that has ended or is not available keeps the events it has, and
   takes no new one.
7. An event of an offer is as close to any other event as it can be, so it
   starts a thread of its own: a reply to it names the event in `thread`, and
   not the offer. The event itself still names its offer in `ref` and
   `thread`. The user decided this on 2026-12-26, after the review. Before
   that, a reply copied the `thread` of the event, so an answer to someone the reader
   does not follow showed under the offer, or nowhere once the offer was gone.
8. It is called an event of an offer, or an event attached to an offer, and
   not a date: "date" reads like a second kind of thing, and it is not one. On
   the card of the offer the word makes sense, so "Dates", "Add a date" and "2
   more dates" stay there. In "Events" the line over the card is "Part of
   “Shaping a loaf”", or "Part of an offer that is not here". The user decided
   this on 2026-12-26 too.

### What changes

1. `event create` takes `--offer <content>`. It refuses an offer that is not
   yours, is not a `teach`, has ended or is not available. `--title` is then
   optional.
2. `readItem` and `src/events.ts`: an event with one `ref` is attached
   to an offer when the offer it names is a `teach` by the same author that the reader has.
   When the reader does not have the offer, it is an event on its own, and
   says "Part of an offer that is not here".
3. An offer in `Feed` gets `dates`: its events that are not past, soonest
   first, each as an event is in `events`. They are not replies in the
   offer's thread.
4. `events` in `Feed` has them too, each with the offer it belongs to.
5. `offer list` shows the next event of each `teach`, and `event list` the
   title of the offer.
6. Removing an offer leaves its events, as removing a post leaves its
   replies. `item remove` on your own offer that has events to come says so
   and asks first.
7. `item edit` works on an event of an offer as on any event: its title, its words and its
   end, and it keeps the `ref` and the `thread`. Until this plan is built,
   `editOwnItem` in `src/own/items.ts` refuses an item with `feed: events`, a
   `when` and a `ref`, because it would drop the headers of the event. Take
   that refusal out for an event of an offer.

### The tabs

1. On a `teach` card in "Offers", under the text, is "Dates", with each event
   as a row: the time, the three buttons, and who answered. With none it
   says "No dates yet". With more than three, the rest are behind "2 more
   dates".
2. On your own `teach` is "Add a date", which opens "Starts", "Ends
   (optional)" and a few words, and each event has "Cancel".
3. In "Events" it is a card like any other, with "Part of “Shaping a
   loaf”" over it as a link to the offer.

### Left out

1. Events on the other kinds.
2. An event that repeats, such as every Tuesday.
3. A private event of a public offer.
4. A limit on how many can come.

## Steps

1. `src/own/items.ts`, `src/verbs/event.ts`: `--offer`, with its checks, the
   `ref` and the `thread`.
2. `src/events.ts`, `src/feed.ts`, `src/views.ts`: which events are of an offer,
   `dates` on an offer, and the offer on an event.
3. `offer list` and `event list`.
4. `Offers.tsx`: "Dates" on a `teach` card, "Add a date" and "Cancel".
5. `Events.tsx`: the line over an event of an offer.
6. `item remove` asking first, and `item edit` on an event of an offer.
7. A scenario in `docs/walkthrough.md` and in the script: Phil offers to
   teach shaping a loaf and adds two Saturdays, Brian answers yes to the
   first and maybe to the second, and Phil cancels the second.

## Tests

1. `readItem` and the feed: an event that names a `teach` by its own author
   is in `dates` of that offer, in `events`, and in no thread. One that names
   a `help`, a post, or an offer by someone else is an ordinary reply. One
   with two `ref` headers is an ordinary reply.
2. `dates`: soonest first, a past one left out, and a cancelled one that is
   not past kept.
3. An offer that is not on disk: its event is in `events` on its own.
4. `event create --offer`: each refusal, with exit 2, and that nothing is
   written. With no `--title` the event has the title of the offer.
5. Answers to two events of one offer are counted apart, and `interested` on
   the offer is counted in neither.
6. The tabs: the rows of events on a `teach` card and none on a `help`. "Add
   a date" and "Cancel" only on your own. The fourth event is behind "1 more
   date". The line over an event in "Events" links to the offer.
7. `item remove` on an offer with an event to come asks, and with none does
   not.
8. `item edit` on an event of an offer keeps `feed`, `when`, the `ref` and the `thread`. The
   test in `test/events.test.ts` that it is refused goes.

## Docs and skills

1. README: point 6 of "Offers" is written. Add `--offer` to the commands,
   and the events of an offer to both tabs in "The local app". Take the link to this plan
   out.
2. `docs/format.md`: rule 3 for writers of "Events" is written.
3. `docs/walkthrough.md`: the scenario.
4. The content skill, for a response that is shown with what it answers and
   not as a reply.

## Done when

1. Phil writes a `teach` titled "Shaping a loaf" and adds two Saturdays.
   Brian fetches, sees both under "Dates" on the offer and in "Events", and
   presses "Yes" on the first.
2. Phil cancels the second. facetcounter-test fetches and sees it as
   "Cancelled" on the offer, and Brian under "Yes" on the first.
3. After the first Saturday, the offer no longer shows that event.
4. `nntp2 event list` shows both events with the title of the offer.
5. `npm run check` passes.

## Result

Built as planned, with these differences.

1. An event has to name its offer with no version, and in its `thread` too, as
   rule 3 for writers in the [format](../../docs/format.md#events) says. An event
   that names it in only one of the two is an ordinary reply.
2. The format says now what a reader does with an event whose offer it does
   not have: it shows the event as one on its own.
3. The "events to come" of an offer that is removed are those that are not
   cancelled. `item remove` gives a `question` and takes `confirm`, and the
   command takes `--yes`. The app says it in the dialog of "Remove".
4. `offer list` leaves out a cancelled event when it prints the next one.
5. A row under an offer has "Details" too, which opens it among the
   events: its words, its replies and "Edit" are there. The row has the title of
   the event when it is not that of the offer.
6. "Add a date" shows only while the offer is available, and takes no
   pictures. `event create --offer` takes `--image`.
7. A check for replies by ghosts looks under an event or under its offer, not
   under both at once, because each is a thread.
8. Scenario 47 is in `docs/walkthrough.md` and `scripts/walkthrough.ts`. It uses
   the lesson from 45, and was not run.

The field `dates` in `Feed`, `app/web/Dates.tsx` and `test/dates.test.ts` keep
their names: they are what the card of the offer shows.

The rules are in `src/events.ts`, and `isAnyEvent` there is the one place that
says whether an item is an event. The rows are in `app/web/Dates.tsx`, and the
tests in `test/dates.test.ts`, `app/web/Offers.test.tsx` and
`app/web/Events.test.tsx`.
