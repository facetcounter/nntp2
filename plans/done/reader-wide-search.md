# Search everything you read

## Goal

A user can search all that their reader has: what they and their connections
wrote, by its words, with a box at the top of the app that shows what matches
as they type. They can narrow it to one kind, one person or one tag, and
pressing a result opens the item where it lives. The same search is a
command, and is what [item-links](../done/item-links.md) uses to find the item to
link to.

## Design

"Search" in the [README](../../README.md#search) says what it is to the
user. The format does not change: search reads what is there. This plan has
how it works.

### What was decided

1. It searches posts, replies, offers, events, the captions of photos, and
   the private posts and messages that the user can open. Ghosts are not
   searched, because they are not kept.
2. There is no index. Search is one function without side effects, `search`
   in `src/search.ts`, that takes the feed and the groups as they are built
   already and gives back what matches. Nothing is written to disk, so the
   words of a private item are never kept in the clear.
3. The page has the feed and the groups in memory, to show them. The search
   box runs `search` on those in the page, so it shows results as the user
   types with no request to the server. The command builds the feed once
   and runs the same function.
4. The order is latest first, always.
5. The box is at the top of the app, over every tab.
6. A phrase in quotes matches those words together and in that order.

### What matches

1. The text of an item is its title, its body, its tags and the name the
   user knows its author by: the alias, the handle, or the start of the key.
   Only the latest version of an item is searched.
2. `parseQuery` splits what is typed into terms:

| Typed            | Matches an item when                                         |
|------------------|--------------------------------------------------------------|
| `prov`           | Some word in its text starts with `prov`                     |
| `"proving over"` | Its body or its title has the word `proving` and then a word that starts with `over`, with only spaces and punctuation between |
| `#bread`         | It has the tag `bread`, and not `breadmaking`                |

3. Every term has to match. Their order does not count, outside a phrase.
4. Capitals and accents do not count: both sides are made lowercase and
   their marks are taken off, with `normalize("NFKD")`.
5. Words are found with `Intl.Segmenter`, so text that has no spaces between
   its words is split too. The page and the command use the same one.
6. A quote that is not closed ends at the end of what is typed. A term with
   no letter or digit in it is left out. With no term left there is no
   search, and nothing is shown.
7. There is no stemming, no help with spelling, and no "not this word".

### Narrowing

1. By kind: `post`, `reply`, `offer`, `event`, `photo` and `message`.
2. By one person, and by one tag.
3. `public`, which leaves out every private item and message. The link
   finder asks for it.
4. These are options of the function, and not a syntax in the box.

### What a result is

1. The kind, the author, the time of the first version, whether it is
   private, the title if it has one, and where it opens.
2. A line of at most 160 characters around the first match in the body, or
   the start of the body when only the title, a tag or the name matched,
   with the places that matched, so the page can mark them.
3. At most 50 are given, and a count of all that matched.

### The verb

1. `feed search <words>... [--kind <kind>] [--by <name or public key>]
   [--tag <tag>] [--public] [--limit <n>]` prints what matches, latest
   first: the kind, who, when, the title or the line, and the reference.
2. The words are joined with spaces, so a phrase is quoted for the shell:
   `nntp2 feed search '"proving overnight"' tin`.
3. It refuses no words, a kind that is not one of the six, and a limit that
   is not 1 to 50. It prints "Nothing found" and exits with 0 when nothing
   matches.
4. Its route is `GET /api/feed/search`. The page does not call it.

### The app

1. At the top, over the tabs, is a box named "Search". Typing in it opens
   the page of results at `#/search/<words>`, and what matches shows as the
   user types, after they pause for a fifth of a second.
2. Over the results are "All" and a button for each kind that has a match,
   with its count, and "12 found". Choosing a connection at the side shows
   only what they wrote. A tag in a result is a link that adds `#<tag>` to
   the box.
3. Each result is a row: the kind, the author and the time, the title, and
   the line with what matched in `<mark>`. A private one has "Private"
   beside its kind.
4. Pressing a result opens the item where it lives, scrolled to and marked:
   a post or a reply in its thread, an offer in "Offers", an event in
   "Events", a photo in "Photos" and a message in its group. `usePage.ts`
   gets an address for one item, `#/item/<public key>/<contentid>`, that
   goes to the right place.
5. With more than 50 it says "Showing the latest 50 of 213. Add a word to
   see fewer."
6. Clearing the box goes back to the tab the user was on. The slash key
   puts the cursor in the box when no field has it. A key that acts alone
   has to be one the user can switch off, so "Look" gets "Press / to
   search", which is on at first.
7. The kinds that are not built yet are left out until they are: offers and
   events have plans of their own.

### Left out

1. An index. [feed-index](../todo/feed-index.md) has it, for when building
   the feed is slow. It has to say what it does with the words of private
   items, which this plan never writes down.
2. People you do not read, and ghosts.
3. Words inside images.
4. "Not this word", "this or that", and searching by date.
5. Saved searches, and being told of new matches.
6. Best match first.

## Steps

1. `src/search.ts`: `parseQuery`, the words of a text, `search`, and the line
   of a result. `src/views.ts`: the shapes.
2. `src/verbs/feed.ts`, `src/cli.ts`, `app/api.ts`: `feed search` and its
   route.
3. `usePage.ts`: `#/search/<words>` and `#/item/<key>/<id>`, and opening an
   item scrolled to and marked.
4. `useSearch.ts` and `Search.tsx`: the box, the page of results, the kinds
   and the row.
5. `App.tsx`: the box over the tabs, and the slash key.
6. `style.css`: the box, the row and the mark.
7. A scenario in `docs/walkthrough.md` and in the script: facetcounter-test
   types "prov", sees Phil's post and Brian's reply, adds `"proving
   overnight"` and sees only Phil's, and opens it.

## Tests

1. `parseQuery`: words, a phrase, a tag, a phrase that is not closed, two
   spaces, and a term of punctuation alone.
2. `search`, on a feed made in the test: the start of a word matches and its
   middle does not. Every word has to match. A phrase matches only in order
   and together, across a comma and a line end, and not across another word.
   `#bread` matches the tag and not `breadmaking`, and not the word "bread"
   in a body without the tag.
3. Capitals and accents: "creme" finds "Crème". Text in Japanese with no
   spaces is found by one of its words.
4. A title, a tag and an author's name each match. An older version's words
   do not.
5. Each kind is found and can be asked for alone. `by` and `tag` narrow.
   `public` leaves out a private post that matches and a message that
   matches.
6. A private post that does not open for the user is not searched.
7. The order is latest first. With 60 matches, 50 are given and the count
   is 60.
8. The line: around the first match, cut at words, with the places marked,
   and the start of the body when only the title matched.
9. `feed search`: each refusal, with exit 2. "Nothing found" exits with 0.
   `--json` gives the same shape as the route.
10. The page: typing shows results with no request to the server, a kind
    filters, a private result is marked as one, and the words are in
    `<mark>`. Pressing a result goes to its address. Clearing the box goes
    back. The slash key focuses the box, not while typing in a field, and not
    when it is switched off.
    The page in the accessibility test, with the count announced.
11. `#/item/<key>/<id>` opens a reply in its thread with the reply marked,
    and says "This is not here" for one that is not.

## Docs and skills

1. README: "Search" under "The idea" is written. Add `feed search` to the
   commands, and the box and the page to "The local app". Take "The app
   does not have it yet" out.
2. `docs/walkthrough.md` and `docs/accessibility.md`: the scenario, and
   searching with the keyboard alone.
3. The app skill and the front-end skill, for code in `src/` that the page
   runs on what it already holds, in place of a request.
4. The structure skill, if it should say that search keeps nothing.
5. `site/verbs.ts`, for `feed search`.

## Done when

1. facetcounter-test types "prov" in the box and sees Phil's post "Proving
   overnight" and Brian's reply about proving, latest first, as they type.
2. Adding `"proving overnight"` leaves only Phil's. Pressing it opens the
   thread with the post marked.
3. `nntp2 feed search prov --kind reply` shows Brian's reply alone.
4. `npm run check` passes.

## Result

Built as planned, in two pull requests. The first was steps 1 and 2:
`src/search.ts`, the shapes in `src/views.ts`, and `feed search` with its route.
The second was the app, and touched:

1. `app/web/usePage.ts`: the addresses of a search and of an item, and one
   listener for all that follows the address. `app/web/usePlace.ts`, new, finds
   the page that has an item, and `app/web/useOpened.ts`, new, marks the item,
   scrolls to it and gives it the focus. `Thread.tsx`, `Feed.tsx`, `Group.tsx`
   and `Messages.tsx` use them.
2. `app/web/useSearch.ts`, `app/web/Search.tsx`, `app/web/useSlashKey.ts` and
   `app/web/itemsIn.ts`, new, with `App.tsx`, `Look.tsx` and `style.css`.
3. Scenario 43 in `scripts/walkthrough.ts` and `docs/walkthrough.md`. Brian's
   post in scenario 41 has other words now, because "prov" would find it too.
4. Tests: `app/web/Search.test.tsx`, new, and cases in those of the addresses,
   the look, the preferences and accessibility.
5. The README, `docs/accessibility.md`, and the app, front-end, ui and structure
   skills. `site/verbs.ts` had `feed search` already.

What the plan did not say, and what was chosen:

1. The box shares the first line of the header with the user's name, and the
   tabs moved to a line of their own under it. The header is one line taller.
2. The tags of a result are beside its author and time, and not in its line.
   The line can be cut in the middle of them, and a `#word` is only a link when the
   item has that tag.
3. A vote opens under "Votes".
4. An item keeps its address while it is open, and the page that has it shows.
   When it is removed there, that page stays, because it says what became of it.
   The thread shows also when the connections chosen have no part in it.
5. With several connections chosen, the results are what any of them wrote. "Only
   mine" does not count, because its button is not on the page of a search.
6. Enter in the box searches at once and takes the focus to the results. With the
   keyboard alone they are a long way from the box otherwise.
7. Typing on in a search replaces its address, so one step back leaves it.
8. Posts show before the messages are read, which takes seconds the first time.
   "Nothing found" waits for both.
