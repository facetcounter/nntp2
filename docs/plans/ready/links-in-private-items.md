# Links in private items

## Goal

A message, a private post, a private reply and a private event can link to another
item, as a public one can, and the link can name a private item. In a chat, "Link to an
item" and typing `[[` find something to link, a link that stands alone shows as a card,
and "Message" on an offer or an event puts a link to it in the box. Whoever can open
what a link names sees it, and everyone else sees that something is there.

## Design

"Links to items" in the [README](../../../README.md#links-to-items) and in the
[format](../../../docs/format.md#links-to-items) say how a link works between public
items, and [item-links](../done/item-links.md) built it. All of it stays. This plan
takes away the rule that a private item has no link, and says what a link to a private
item shows.

### What was decided

1. The user asked on 2026-12-29 that anything can be linked from a message, public or
   private, and on 2027-01-01 that links work in a chat as they do elsewhere.
2. **The author may link anything.** Nothing is refused because of who can read what.
   The tool knows who can read an item only when its user wrote it, so it cannot check
   the rest, and a rule that holds for some links only would mislead.
3. **The reader decides what shows.** A link in a private item to a private item shows
   the item to someone who can open it, and the placeholder for a private item to
   someone who cannot. This is what the stub had decided, seen from the reader: a link
   to a private item works for the people who can read both.
4. **A public item still names only public ones.** `refuseLinks` goes on refusing it,
   and a reader goes on showing the placeholder, also to someone who can open the item.
   A public link to a private item would tell everyone that it exists and who can see
   it.
5. **A link can name a message.** The user decided on 2027-01-01 that there is no harm
   in it. A message is a private item, so it follows the same two rules: only a private
   item names it, and it shows to whoever is in its group.
6. **No new version of the format.** A reader that has not updated shows such a link as
   its words, which is what the format tells it to do today, and no item becomes
   invalid. The [changing-the-format skill](../../../.claude/skills/changing-the-format/SKILL.md)
   asks for a changeset only when an older reader would misread a file.

### The format

In "Links to items":

1. Writers, rule 1: a link is in the body of an item whose type is `text/markdown` or
   `application/x-nntp2-message`, public or private. A photo's caption still has none.
2. Writers, rule 2: a link in a public item names a public item. A link in a private
   item names any item, a message too. It never names a version.
3. Readers, rule 1: take out "The same goes for every `nntp2:` link in a private item".
4. Readers, rule 4: the placeholder shows when the reader does not have the item, when
   it cannot open it, and when the link is in a public item
   and names a private one.
5. A new rule for tools: say to the author, when they wrote what a link names, which
   readers of the item with the link cannot open it.

### What the author is told

1. The verb gives a line in `notes`, as `sameReaders` does for names it leaves out,
   when the user wrote the private item that a link names and someone who can read the
   new item cannot read that one: "philLapsley cannot open what this links to." It
   refuses nothing.
2. For a private item by someone else it says nothing: nobody but its author knows who
   can read it. A message is the exception, because everyone in its group knows the
   group: the note is given for a message that anyone wrote.
3. The line under the box that says who can read what is written,
   `ChooseReaders` and `SameReaders` in `app/web/Readers.tsx`, stays as it is.

### What a link tells

The README says these where it says what a link does:

1. A link is sealed with the body, so nobody but the readers learns of it.
2. A link to a private item or a message tells those readers that it exists, who wrote
   it, and that the author of the link could see it. Someone who writes to you privately may not expect that.
3. "Try to fetch" on a placeholder still tells a host who asks, as now. The link came
   in private, so it also tells the host that someone was sent it.

### In the code

1. `refuseLinks` in `src/verbs/readers.ts` refuses only a public item with a link to a
   private one. It gives the notes of "What the author is told". `message create`,
   `item edit`, `reply create`, `post create` and `event create` call it as they do.
2. `itemView` in `src/feed.ts` no longer leaves the links out of an item with `to`.
   `messageView` in `src/groups.ts` gives `links` too.
3. `linksTo` in `src/verbs/feed.ts` is told whether the item with the link is private.
   For a private one it gives `item` for a private item that opens, with `private` set
   as well, so that the card can say so. `LinkView` in `src/views.ts` says that.
   `LinkedItem` gets the kind `message`, for one whose group the user is in: who wrote
   it, when, and its first words. It has no title. A message that changes the title of
   its group shows as that change.
4. `useLinkFinder` is offered in every box. In the box of something private, and in a
   chat, the search it runs takes private items and messages too: `public` in
   `src/search.ts` is what leaves them out today.
5. `Group.tsx` gives `Markdown` the links of a message, and has `LinkFinder` and
   `LinkHint` at the box, as `Compose.tsx` has. A card for a private item says
   "Private" in its `Meta` line. A card for a message opens its chat at that message,
   with `itemPage`, as a search result for one does.
6. "Message" on an offer or an event, `messageAbout` in `app/web/usePage.ts`, puts a
   link to it alone in the first paragraph of the box, where it put its title.
7. `withReferences` in `src/cli.ts` is used for a message and a private item too.

### Left out

1. A link from a public item to a private one, or to a message.
2. A link in a photo's caption.

## Steps

1. The format and the README, with this plan.
2. `refuseLinks`, its notes, and the five verbs. The tests of the verbs.
3. `linksTo`, `itemView`, `messageView` and `LinkView`.
4. The finder in private boxes and in a chat, and the search it runs.
5. Cards in a chat and in private items, with "Private" on one.
6. "Message" on an offer and on an event.
7. The commands: `message list` and `feed show` with references.
8. A scenario in the walkthrough: Brian links a post and a private post of theirs in a
   chat with Phil and facetcounter-test, and each sees what they can open.

## Tests

1. `message create`, and a private post, reply and event, take a link to a public item
   and to a private one. A public post with a link to a private item is refused as now.
2. The note names each reader who cannot open the user's own private item that is
   linked, and nothing is said of someone else's.
3. For a link in a message to a private post: a reader of both gets the item, a reader
   of the message only gets the placeholder for a private item, and neither learns who
   the readers of the post are.
4. The same link in a public item that an older tool or a stranger wrote shows the
   placeholder to everyone.
5. A link in a chat to a message of another chat shows its card to someone who is in
   both, and opens that chat at the message. Someone who is in the first only gets the
   placeholder, and the author was told so. In a public item it is refused, and shows
   the placeholder.
6. The finder in a chat offers a private item and a message that the user can open, and in the box of
   a public post it does not.
7. A message that an older version wrote, with `nntp2:` in its text, shows its link
   now.
8. "Message" on an offer starts the chat with a link to the offer in the box.
9. The components: a card in a chat, "Private" on a card, and the finder at the box,
   each through axe in `app/web/accessibility.test.tsx`.

## Docs and skills

1. `docs/format.md`, "Links to items".
2. README: "Links to items", where rule 6 now says what is private, "Messages", and
   the commands.
3. The [content skill](../../../.claude/skills/content/SKILL.md) and the
   [app skill](../../../.claude/skills/app/SKILL.md), where they say that a private
   item has no link.
4. [private-offers](private-offers.md), whose "Left out" names this plan.
5. `site/roadmap.ts`.

## Done when

Brian writes a message to Phil with `[[`, picks a post, and Phil sees its card in the
chat. A link to a private post of Brian's that Phil cannot open shows "A private item by
brianKantor" to Phil, and Brian was told so when sending. `npm run check` passes.
