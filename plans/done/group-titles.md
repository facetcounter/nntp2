# A title for a group

A group is named by the list of who is in it, which is long and says nothing
about what it is for. Anyone in a group can give it a title by sending a
message that changes it. The message shows in line with the others, as
"brianKantor changed the group's title to: Bike trip", so everyone sees who
named it and when.

## Goal

The user said these while reviewing the app on 2026-12-26:

1. "A message should be able to be a change conversation title and it would
   show in line as '... changed the group's title to: ...'. It should be
   initiated by clicking on the title shown at the top of the message list
   and submitted by hitting return. Under that somehow show recipients, but
   compact."
2. "In the left messages summary bar figure out a way to show discussion
   title and recipients."
3. On what it is in a file: "it can be a message with a header or tag and the
   title just be treated different by the reader."

## Design

### The format

`docs/format.md` says under "Messages" that a group has no name. That
changes: a group still has no owner and no id, and nothing but messages makes
it, but it can have a title, which a message gives it.

1. A message that changes the title is an ordinary message with one more
   inner header, `group-title: <the title>`. Not `title` or `tag`: a reader
   of today treats a message that has either as missing, and one with a
   header it does not know as a message. So this is an optional header, as
   rule 3 of the `changing-the-format` skill asks, with no new version and no
   changeset.
2. Its body is the title and nothing else. A reader that does not know the
   header shows that as a message, which is the least wrong thing it can
   show. A reader that knows the header shows the line about the change, and
   never the body.
3. A title is one line of UTF-8 with no control characters, at most 80
   characters after spaces at its ends are taken off, and not empty. A reader
   ignores a `group-title` that is malformed or that repeats, and then shows
   the message as an ordinary one.
4. **Which title a group has.** Of the title changes a reader has that
   verified and are not removed, the one whose `created` is latest. When two
   have the same time, the one whose author has the greater public key, as
   text. Every reader who has the same messages gets the same title. The time
   is the author's claim, as the `timestamps` skill says, so someone in the
   group can write a later one to win. That costs a title, in a group they
   are in already, and is accepted.
5. **Removing** a title change works as for any message. The title is then
   what the rule gives without it: the one before, or none.
6. **No editing.** A title change has no "Edit". A new one replaces it. A
   reader treats a newer version of one as it treats any version of a
   message, and the rule above goes by the newest version of each.
7. A group with no title is named by its people, as now.

### The command

One verb that sends a title change to a group, named and defined as the
`verbs` skill says, with a command and a route from the one definition. It
refuses what rule 3 above refuses, and a group that the user is not in.
`group list` prints the title of each group that has one.

### The app

1. **The heading of a group** is its title, or its people when it has none.
   Under a title is one line with the people, in `--meta` and `--muted`, cut
   off at the end with how many more there are, such as "brianKantor,
   philLapsley +3". The whole list is what a screen reader gets.
2. **Changing it.** The heading is a button. A press turns it into a box
   with the title in it, or empty when there is none. Return sends the
   change. Escape, and leaving the box, put the heading back and send
   nothing. An empty box sends nothing. The box has a label, and the focus
   goes back to the heading afterwards.
3. **Publishing.** A title change is saved and published as a message is:
   "Not published yet" until then, and at once when the user chose that.
4. **In the list of messages** it is a line and not a card of text:
   "brianKantor changed the group's title to: Bike trip", with the time, and
   for your own "Remove" and "Not published yet". Yours says "You changed".
5. **The list of groups beside the messages** has two lines for a group with
   a title: the title, and under it the people, as in 1. A group with no
   title has the people on one line, as now.
6. **People who are not your connections** stay as a list under the heading,
   each with "Add connection". The branch `ui-review` already shows only
   those, in `Group.tsx`.
7. **The first message in a group** asks what it asks now, also when it is a
   title change.

## Steps

1. `docs/format.md`: "Messages", with the header, the rules for a reader and
   the rule for which title holds. Then the README, where it says what a
   group is.
2. Reading: the title of a group in what `group list` and the app are given,
   and each message that is a title change marked as one.
3. Writing: the verb, its command and its route.
4. The app: the heading, the box, the line in the list of messages, and the
   list of groups.
5. Tests, the walkthrough, the docs and the skills.

## Tests

1. A message with a well-formed `group-title` gives the group that title, and
   is listed as a title change.
2. Of two, the later holds. With the same time, the greater public key holds,
   whatever order they were read in.
3. Removing the one that holds gives the one before, and removing the only
   one gives none.
4. A malformed, empty, too long or repeated `group-title` gives no title, and
   the message shows as an ordinary one.
5. A file in `test/formats/` with the header, read by the code as it is, and
   a message without the header still read as before.
6. The command refuses a bad title and a group the user is not in.
7. In the app: a press on the heading, Return, and the line appears; Escape
   sends nothing; the list of groups shows the title and the people; the
   line with the people is cut off and still read out whole.
8. `app/web/accessibility.test.tsx` draws a group with a title, the box, and
   the list of groups.

## Docs and skills

1. `docs/format.md` and `README.md`, in the same change as the code.
2. `docs/walkthrough.md` and `scripts/walkthrough.ts`: a scenario in which
   Brian titles a group and Phil sees it after a fetch.
3. `.claude/skills/content/SKILL.md`, where it says what a group is, and
   `.claude/skills/verbs/SKILL.md` if the verb adds a kind of thing.
4. `site/verbs.ts`, for the new verb.

## Done when

With two simulated users in a group, one presses the heading, types a title
and presses Return, publishes, and the other fetches and sees the title at
the top, in the list of groups, and the line in the messages. `nntp2 group
list` prints it. `npm run check` passes.

## Result

Built as designed. The rules of a title are in `src/message.ts`, the verb is
`group set` in `src/verbs/group.ts`, and the page has `app/web/GroupTitle.tsx`
and `app/web/useGroupTitle.ts`. What the plan left open, or what differs:

1. The verb is `group set --with <who>... --title <title>`. It refuses a group
   with no message yet: the first message starts a group, and a title does not.
2. Of two changes at the same time by the same author, the one with the greater
   content id holds. The plan named only the author's key, which cannot tell
   those apart.
3. The white space at the ends of a title is taken off as JavaScript's `trim`
   does, and not only plain spaces, so that a title of other white space counts
   as empty.
4. A box that has the title the group has already sends nothing.
5. The short line of people names two, and then how many more there are.
6. A group that is not read keeps the title that the messages of the user and
   their connections give it, because nobody else in it is read then. Its
   heading is no button.
7. `envelopeOf` and `addressOf` moved from `src/verbs/message.ts` to
   `src/verbs/envelope.ts`, because `group set` and `message create` both need them.
8. `Section` has `under`, for what is said straight under a label.
9. `test/formats/1/` has two more files, a message and a change of a title. The
   files that were there are as they were.
10. Scenario 48 is in `docs/walkthrough.md` and `scripts/walkthrough.ts`. It was
    not run. The same steps were done with two simulated users in Chrome.

## Decided after it was built

The user said these on 2026-12-26, to what the builder asked:

1. White space at the ends of a title is taken off, and not only plain spaces.
2. Of two changes at the same time, the greater item key holds.
3. Characters that show nothing, that turn text around, and line separators are
   not refused here. They are to be refused by every verb and every fetch, which
   is the plan sanitizers.
4. Nothing is done here about a title with a time far in the future. This plan
   assumes that nobody writes one. Times far in the future and far in the past
   are in the plan sanitizers too.
