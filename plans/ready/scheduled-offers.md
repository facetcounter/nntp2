# Dates for teaching

## Goal

Someone who offers to teach something can give the offer dates, as many as
they like. The offer shows the dates to come, people answer yes, no or maybe
to each, and a date that has passed drops out.

## Design

"Offers" and "Events" in the [README](../../README.md#offers) and in the
[format](../../docs/format.md#events) have the rules: a date of an offer is
an event that answers it. This plan has what our own tool and app do.

It waits for [events](../done/events.md), which has the event, its states, its
answers and its card, and through it for [offers](../done/offers.md). This plan joins
the two and adds no header.

### What was decided

1. Only a `teach` offer has dates. Help is arranged in a message, and a thing
   to give or to lend has no date.
2. A date is an event with a `ref` and a `thread` that name the offer, by the
   author of the offer. Someone else's event that names it is an ordinary
   reply.
3. Each date is answered on its own. "Interested" on the offer says nothing
   about any date, and stays.
4. The offer shows only the dates that are not past, soonest first. A
   cancelled one shows as cancelled until it has passed.
5. A date takes the title of its offer when the author gives none.
6. An offer that has ended or is not available keeps the dates it has, and
   takes no new one.

### What changes

1. `event create` takes `--offer <content>`. It refuses an offer that is not
   yours, is not a `teach`, has ended or is not available. `--title` is then
   optional.
2. `readItem` and `src/events.ts`: an event with one `ref` is a date when
   the offer it names is a `teach` by the same author that the reader has.
   When the reader does not have the offer, it is an event on its own, and
   says "A date of an offer that is not here".
3. An offer in `Feed` gets `dates`: its events that are not past, soonest
   first, each as an event is in `events`. They are not replies in the
   offer's thread.
4. `events` in `Feed` has the dates too, each with the offer it belongs to.
5. `offer list` shows the next date of each `teach`, and `event list` the
   title of the offer.
6. Removing an offer leaves its dates, as removing a post leaves its
   replies. `item remove` on your own offer that has dates to come says so
   and asks first.
7. `item edit` works on a date as on any event: its title, its words and its
   end, and it keeps the `ref` and the `thread`. Until this plan is built,
   `editOwnItem` in `src/own/items.ts` refuses an item with `feed: events`, a
   `when` and a `ref`, because it would drop the headers of the event. Take
   that refusal out for a date.

### The tabs

1. On a `teach` card in "Offers", under the text, is "Dates", with each date
   as a row: the time, the three buttons, and who answered. With none it
   says "No dates yet". With more than three, the rest are behind "2 more
   dates".
2. On your own `teach` is "Add a date", which opens "Starts", "Ends
   (optional)" and a few words, and each date has "Cancel".
3. In "Events" a date is a card like any other, with "A date of “Shaping a
   loaf”" over it as a link to the offer.

### Left out

1. Dates on the other kinds.
2. A date that repeats, such as every Tuesday.
3. A private date of a public offer.
4. A limit on how many can come.

## Steps

1. `src/own/items.ts`, `src/verbs/event.ts`: `--offer`, with its checks, the
   `ref` and the `thread`.
2. `src/events.ts`, `src/feed.ts`, `src/views.ts`: which events are dates,
   `dates` on an offer, and the offer on an event.
3. `offer list` and `event list`.
4. `Offers.tsx`: "Dates" on a `teach` card, "Add a date" and "Cancel".
5. `Events.tsx`: the line over a date.
6. `item remove` asking first, and `item edit` on a date.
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
3. An offer that is not on disk: its date is in `events` on its own.
4. `event create --offer`: each refusal, with exit 2, and that nothing is
   written. With no `--title` the date has the title of the offer.
5. Answers to two dates of one offer are counted apart, and `interested` on
   the offer is counted in neither.
6. The tabs: the rows of dates on a `teach` card and none on a `help`. "Add
   a date" and "Cancel" only on your own. The fourth date is behind "1 more
   date". The line over a date in "Events" links to the offer.
7. `item remove` on an offer with a date to come asks, and with none does
   not.
8. `item edit` on a date keeps `feed`, `when`, the `ref` and the `thread`. The
   test in `test/events.test.ts` that it is refused goes.

## Docs and skills

1. README: point 6 of "Offers" is written. Add `--offer` to the commands,
   and the dates to both tabs in "The local app". Take the link to this plan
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
3. After the first Saturday, the offer no longer shows that date.
4. `nntp2 event list` shows both dates with the title of the offer.
5. `npm run check` passes.
