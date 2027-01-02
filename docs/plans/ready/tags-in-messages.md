# Tags in messages

## Goal

`#bread` in a message is a tag, as it is in a post. It is a link to the page of that tag,
the page leads to the message in its chat, the list of tags counts it, and a search for
`#bread` finds it.

## Design

"Tags" in the [README](../../../README.md#tags) and in the
[format](../../../docs/format.md#tags) say what a tag is, and [tags](../done/tags.md)
built it. A post has its tags in `tag` headers, which its author's tool writes from the
`#words` in its text. A message gets the same.

### What was decided

1. The user asked on 2027-01-01 that tags work in a chat, and that the page of a tag
   and the search show messages.
2. **A message has `tag` headers**, as a post has. One rule then holds for every item:
   a reader uses only the header. A message is a private item, so its tags are sealed
   inside it with its other headers, and nobody outside the group sees them.
3. **No new version of the format.** The format says in two places what a reader does
   with a `tag` on a message, and they disagree. "Tags" says to ignore it, and that it
   never makes the item invalid. "Messages" says that a message with one is missing.
   The code has always done the first: `checkMessage` in `src/message.ts` refuses a
   title, a `ref` and a file, and not a tag, in versions 1.0.0 and 1.0.1 too. So a
   reader that has not updated shows a message with tags as it shows any message, and
   only the tags do nothing there. This plan makes "Messages" say what the code does.
4. **Messages that are written already get no tags.** They have no header, and a
   reader never takes a tag from the text. Editing one gives it the tags of its new
   text, as editing a post does.
5. **A message is under its tags everywhere a post is**: the page of a tag, the list
   of tags and the search. The search looks through messages already and gives them
   no tags, so `#bread` finds none today.
6. **Only the people of the chat see it there**, as with a tag on a private post: "You
   see a tag as far as you read" in the README.

### The format

1. "Tags", rule 1 for writers: a post or a response whose type is `text/markdown`, and
   a message, may have up to 8 `tag` headers. A message that changes the title of its
   group has none.
2. "Messages", rule 3 of what makes a message missing: it has no `title`, `ref` or
   `file`. The `tag` goes out of that list.
3. "Tags", rule 1 for readers, stays: a `tag` on an item that may have none is ignored.
   That is what every reader before this change does with one on a message.

### In the code

1. `canHaveTags` in `src/item.ts` takes a message, and not one with `group-title`.
2. `message create` and `item edit` write the tags of a message from its text with
   `tagsIn`, as `post create` and `reply create` do.
3. `messageView` in `src/groups.ts` gives `tags`, from the item.
4. `Group.tsx` gives them to `Markdown`, which draws the links as it does for a post.
5. `messagesIn` in `src/search.ts` gives a message its tags, where it gives none. A
   search for `#bread` then finds it, and `public` still leaves every message out.
6. The page of a tag, `app/web/TagPage.tsx`, has a row for each message with the tag,
   beside those for photos, offers and events: "Message", who wrote it, its first
   words, and a link to it with `itemPage`, which opens its chat at the message.
7. `USES` in `src/tags.ts` gets "messages", so that `tag list`, `tag show` and the list
   of tags in the app count them. Whatever reads the tags of everything for those, in
   `src/verbs/tag.ts`, reads the groups too.

### Left out

1. Tags for messages that were written before this. See "What was decided", 4.
2. A reader that shows a message although it has a title, a `ref` or a file that it
   does not know what to do with: [tolerant-messages](../todo/tolerant-messages.md).

## Steps

1. The format and the README, with this plan.
2. `canHaveTags`, and the two verbs that write a message.
3. `messageView`, its type in `src/views.ts`, and `Group.tsx`.
4. The search.
5. The page of a tag, the list of tags and the two commands.

## Tests

1. `message create` with "more on #bread" writes `tag: bread` inside the sealed item
   and nothing of it in the file. An edit to "more on #rye" has `tag: rye` only. A
   change of the title of a group with `#bread` in it has no tag.
2. A message with a `tag` header that `checkMessage` is given is a message. This is
   the test that an older reader still shows it: break the check and see it fail.
3. In a chat `#bread` is a link to the page of the tag, and `#bread` inside code is
   text.
4. A search for `#bread` finds a message with it, and with `public` it does not.
5. The page of `#bread` has a row for the message, which opens its chat at it. The list
   of tags and `tag list` count it, and a tag that is only in a chat is in the list.
6. Someone who is not in the chat has no such row and no such count.
7. A message with no `tag` header and `#bread` in its text has no tag.
8. The page of a tag with a message on it goes through axe in
   `app/web/accessibility.test.tsx`.

## Docs and skills

1. `docs/format.md`, "Tags" and "Messages".
2. README, "Tags", "Search" and "Messages", and the commands `tag list` and `tag show`.
3. The [content skill](../../../.claude/skills/content/SKILL.md), where it says what has
   tags.
4. `site/roadmap.ts`.

## Done when

Brian writes "more on #bread" to Phil. Both see `#bread` as a link, the page of the tag
leads each of them back to the message, and a search for `#bread` finds it. A copy of
nntp2 at version 1.0.1 still shows the message. `npm run check` passes.
