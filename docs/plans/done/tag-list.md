# A list of the tags in use

## Goal

The user opens one page that lists every tag that they and their connections
use, with how many threads, photos, offers, events and people each has, and
goes from a row to the page of that tag. Until now the page of a tag opened only from an item
that has it, so nothing showed what there is to read about.
`nntp2 tag list` prints the same list.

## Design

"Tags" in the [README](../../../README.md#tags) and in the
[format](../../format.md#tags) say what a tag is. The page of a tag is
described where the README describes the feed's pages. This plan adds what
follows, and changes what that page shows only as rule 6 below says.

### What the list counts

1. The list is made from the feed, as the page of a tag is. A tag is in the
   list when the page of that tag would show at least one thread, photo, offer
   or event.
2. The number of threads of a tag is the number that its page shows: each
   thread in which the post or any reply has the tag. The two numbers can
   then never disagree.
3. The number of people of a tag is the number of different authors of the
   posts, replies, photos, offers and events there that have the tag themselves. The user
   is one of them when they wrote one.
4. A private item counts like any other, with no mark. The list is made from
   the user's feed, and the page of the tag already shows those items. The
   list is as private as the feed is: someone who shows it to others shows
   the tags of what was sent only to them.
5. The connections chosen at the side do not narrow the list, as they do not
   narrow the page of a tag.
6. A photo, an offer or an event is in no thread of the feed, so each kind is
   counted apart, with its own word. A kind with none is left out: "2 threads, 1
   photo, 3 people". An offer or an event also counts when only a reply to it
   has the tag. A row leads to the page of the tag. Under its threads that
   page has one line for each photo, offer and event with the tag, a link to
   that item. It says "Nothing you read has this tag." only when there is none
   of any kind.

### The order

1. By the number of people, the most first. Someone who writes a great deal
   counts once, so one person does not decide what comes first.
2. Then by the number of threads, photos, offers and events together, the most
   first.
3. Then by the tag, in the order of its characters.

### The page

1. The page is at `#/tags`. It is one page, like "Preferences", and not one
   for each thing as the page of a tag is.
2. Its heading is "Tags". Each row is the tag as a link to its page, then the
   numbers in words, such as "12 threads, 3 people", with "1 thread" and
   "1 person" for one.
3. With no tag in the feed it says "Nothing you read has a tag."
4. Two links lead to it. "Tags" stands in the header beside the search box,
   and shows only when the search box does. "All tags" stands in the heading
   of the page of each tag.
5. It is not a tab beside "Events". The tabs are kinds of content, and a tag
   is not one.
6. The page counts from the feed that the app has already loaded, with the
   same function that the command uses. It asks the server for nothing more.

### The command

1. The verb is `tag list`, defined once in `src/verbs/tag.ts` as the
   [verbs skill](../../../.claude/skills/verbs/SKILL.md) says. `tag` is a new
   thing. The route `/api/tag/list` then exists, although the page does not
   use it.
2. It takes no input. It gives the tags in the order above, each with its
   numbers.
3. The command prints one line for each tag, such as
   `#bread  12 threads, 3 people`, and "Nothing you read has a tag." when
   there is none.
4. `feed show --tag <tag>` prints the threads, as it did. When there are none and
   a photo, an offer or an event has the tag, it says so. It shows a feed, so
   it is not moved under `tag`.

## Steps

1. In `src/feed.ts`, beside `withTag`, add a function that takes a feed and
   gives the list: each tag with its threads and its people, in order. Test
   it in the test file of the feed.
2. Add `src/verbs/tag.ts` with `tag list`, and put it in the list in
   `src/verbs/index.ts`. Add how it prints in `src/cli.ts`.
3. Add the page `tags` to `app/web/usePage.ts`, and a component for it that
   uses `useFeed` and the function of step 1.
4. Add the "Tags" link to the header in `app/web/App.tsx`, and "All tags" to
   the heading of `app/web/TagPage.tsx`.
5. Add scenario 53 to `docs/walkthrough.md` and `scripts/walkthrough.ts`.
6. Change the README and the skills as "Docs and skills" lists.

## Tests

1. A tag that only a reply has is listed, with the thread of that reply
   counted once.
2. A thread in which the post and two replies have one tag counts as one
   thread, and as many people as wrote those three.
3. One person with five threads under a tag comes after two people with one
   thread each under another.
4. Two tags with the same numbers are in the order of their characters.
5. A private item that the user can open counts. A placeholder, which has no
   tags, does not.
6. The number of threads of each tag equals the number of threads that
   `withTag` gives for it.
7. A feed with no tag gives an empty list, the page says "Nothing you read
   has a tag.", and so does the command.
8. `tag list` passes what `test/verbs.test.ts` asks of every verb.
9. The page passes `app/web/accessibility.test.tsx`: the list is a list, each
   row's link is named by its tag, and the link of the page being shown has
   `aria-current`.
10. Scenario 53: after scenario 42, facetcounter-test presses "Tags", reads
    `#bread` with its thread, its photo and its people, presses it and lands on
    the page of that tag, presses "All tags" and is back at the list, then goes
    to that page again and from there to the photo.
11. A photo, an offer and an event with a tag each count, and so does a reply to
    an offer or an event. The page of the tag links to each, also when no
    thread has the tag.

## Docs and skills

1. README: say under the page of a tag that "Tags" in the header and "All
   tags" lead to the list, what a row shows, the order, that a private item
   counts, and that `nntp2 tag list` prints it.
2. `docs/walkthrough.md`: scenario 53, and its row in the table at the top.
3. The `verbs` skill, if it lists the things: add `tag`.
4. `site/roadmap.ts` names `tag-list`. It needs no change while the file
   keeps its name.

## Done when

1. "Tags" in the header opens the list, a row opens the page of its tag, and
   "All tags" goes back.
2. `nntp2 tag list` prints the same tags in the same order.
3. `npm run check` passes, and scenario 53 passes in the walkthrough.

## Result

Built as designed. `tagsOf` in `src/feed.ts` makes the list, `tagUse` in
`src/tags.ts` says the numbers in words, the verb is in `src/verbs/tag.ts`,
the page is `app/web/TagsPage.tsx`, and `app/web/TagPage.tsx` has the links to
photos, offers and events. What the plan left open, or what changed:

1. Rule 6 first said that a photo, an offer or an event counts as the thread it
   is in, and they are in none. The user decided on 2026-12-27 that a tag that
   only they have is in the list, and that the page of a tag links to them. The
   rules above are written as decided.
2. With as many people, the order goes by all kinds together, and not by the
   threads alone.
3. `feed show --tag` said "Nothing you read has this tag." for a tag that only a
   photo, an offer or an event has. It now says that one of those has it.
4. A reply by a ghost that the feed shows counts, and the ghost is one of the
   people, because the page of the tag leads to it.
5. The list is an `ol`, because its order says something. Each tag is a link in
   brackets, as the links in the list of groups are.
6. Scenario 53 stands and runs straight after 42, whose photo it needs, although
   its number is higher. The walkthrough was not run.
7. `site/verbs.ts` has the verb too, which its test asks for.
