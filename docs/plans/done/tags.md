# Tags

Priority: low.

## Goal

An author can put tags on a post or a reply by writing `#bread` in it, and
the reader can show everything that you and your connections wrote under one
tag. It gives the feed topics, as newsgroups gave Usenet, without anyone
owning the topic.

## Design

"Tags" in the [README](../../../README.md#tags) says what a tag is to the user,
and "Tags" in the [format](../../format.md#tags) has the header, what a
tag may contain, and the rules for writers and readers. This plan has only
what our own tool and app do.

### What was decided

1. A tag is both text in the body and a `tag` header. The author types
   `#bread`, the tool writes the header, and a reader uses only the header.
2. A tag is lowercase ASCII letters, digits and hyphens, 1 to 64 characters.
3. A reply does not take the tags of what it answers. The reader works out
   what to show.
4. The tags of a private item are sealed inside it.

### Finding tags in a body

`tagsIn(text)` in a new `src/tags.ts` gives the tags of a body, in the order
they first occur. The tool and the app both use it, so what is written and
what is shown as a link cannot differ.

1. A tag starts at a `#` that is the first character of the text, or follows
   whitespace or `(`.
2. It runs to the next whitespace or the end. Trailing punctuation,
   `.,;:!?)`, is taken off. What is left has to be a tag as the format
   defines it, once its capitals are made lowercase, and its first character
   has to be a letter. So `#Bread.` gives `bread`, and `#123`, `#café` and
   `#a_b` give nothing: none of them is cut short to make a tag.
3. Nothing is found in a fenced code block, in a code span, or in the address
   of a link. A heading, `# Bread`, has a space after the `#`, and is none.
4. After the eighth different tag, the rest are text.

Do not parse Markdown for this. The server has no Markdown parser, and a scan
of the lines that skips code is enough. `isTag(value)` is in the same file,
and `readItem` and the index use it.

### Writing

1. `post create`, `reply create` and `item edit` set the tags of what they
   write to `tagsIn` of its body. There is no `--tag` option and no box for
   tags in the app: the body is the one place an author writes them.
2. An edit takes its tags from the body it writes. One that changes only the
   title leaves the body, and so the tags, as they were.
3. A private post or reply has them in its inner headers. `writeItem` refuses
   a `tag` on any other type, as it refuses a `thread` on a private item.
4. A message, a motion and every other type get no tags, whatever their text.
5. The index has `tags` for each item that has any, from `src/indexfile.ts`.
   An index written before this is stale by comparison, and is written again
   at the next publish, as any stale one is.

### Reading

1. `readItem` gives `tags` on an `Item`: those a reader uses, by rule 1 for
   readers in the format. It is an empty list on every type that has none.
2. `ItemView` in `src/views.ts` gets `tags`.
3. `withTag(feed, tag)` gives the feed with only the threads in which the
   post or any reply has the tag. A placeholder has no tags. The command and
   the app both use it.
4. `feed show --tag <tag>` shows that. A value that is not a tag exits 2.

### The app

1. The page of a tag is `#/tag/<tag>`, in `usePage.ts`. Its heading is the
   tag with its `#`, and under it are the threads from `withTag`, shown as
   the feed shows them. With none: "Nothing you read has this tag."
2. It asks the server for nothing new. The feed the app already has is
   filtered in the browser.
3. In a body, `#bread` is a link to that page when the item has the tag, and
   text when it has not. `Markdown.ts` gets the item's tags and a remark
   plugin that makes the links, in text nodes only.
4. A tag of the item that is not in its body, as another tool may write,
   shows under the text in a row of links, "Tags: #bread".
5. A tag page is not in the bar. A user gets there from a tag in an item.
6. The placeholder of the box for a post says "Write a post. Markdown works,
   and #tags."

### Left out

1. A list of the tags in use, with counts. It gets a stub, `tag-list`, when
   this is done.
2. Following a tag, and tags on motions and messages.
3. Tags of people you do not read. A tag shows as far as your connections go,
   and ghosts are not searched for one.

## Steps

1. `src/tags.ts`: `isTag`, `tagsIn`, and their tests.
2. `src/item.ts`: `tags` on `Item`, read by the format's rules and written by
   `writeItem`, outside for a public item and inside for a private one.
3. `src/own/items.ts`: creating a post or a reply, and editing, set the tags
   from the body.
4. `src/indexfile.ts`: `tags` in the index, read and written.
5. `src/views.ts`, `src/feed.ts`: `tags` on `ItemView`, and `withTag`.
6. `src/verbs/feed.ts`, `src/cli.ts`: `feed show --tag`.
7. `app/web/usePage.ts`, `App.tsx`: the page of a tag.
8. `app/web/Markdown.ts`, `Thread.tsx`: the links in a body, and the row of
   tags that are not in it.
9. A scenario in `docs/walkthrough.md`: Brian writes a post with `#bread`,
   Phil a reply with `#sourdough` to another post, and facetcounter-test
   opens each tag.

## Tests

1. `tagsIn`: each case under "Finding tags in a body", a tag twice, two tags
   that differ only in capitals, nine tags, and a `#` in a fenced block, a
   code span and a link's address.
2. `readItem`: a malformed `tag`, a repeated one and a ninth are ignored and
   the item is still valid. A `tag` on a reaction, a message and the file of
   a private item is ignored.
3. `writeItem`: a private post has its tags inside and none in its file, and
   someone it is not for learns none. A `tag` on a reaction is refused.
4. An edit of the text changes the tags, and an edit of the title keeps them.
5. A reply to a tagged post has no tags of its own.
6. The index has `tags` for a tagged item, none for an untagged or a private
   one, and the same tree gives the same bytes.
7. `withTag`: a tagged post, an untagged post with a tagged reply, and a
   thread with neither. A private tagged post shows for a reader it is for
   and not for another.
8. `feed show --tag Bread!` exits 2.
9. The app: a tag in a body is a link only when the item has it, the page of
   a tag shows its threads, and the empty page has its sentence. The page
   passes the accessibility tests.

## Docs and skills

1. README: "Tags" under "The idea" is written. Add `feed show --tag` to the
   list of commands, and the page to "The local app".
2. `docs/format.md`: "Tags", the header table, "Private items", "Messages"
   and "The index" are written. No new `nntp2` version and no changeset: the
   header is optional, and a reader that does not know it ignores it.
3. `docs/walkthrough.md`: the new scenario.
4. The content skill, where it lists what an item has, and the app skill for
   the new page.

## Done when

1. Brian writes "Proving overnight #bread", publishes, and facetcounter-test
   fetches, presses `#bread` in the post and sees the thread on the page of
   the tag.
2. `nntp2 feed show --tag bread` shows the same thread.
3. `npm run check` passes.

## Result

Built as planned. What it touched:

1. `src/tags.ts`, new: `isTag`, `tagsIn`, and what both sides share,
   `usableTags` for the headers and `writtenTags` for the words.
2. `src/item.ts`: `tags` on `Item` and `NewItem`, and `canHaveTags`.
   `src/own/items.ts` and `src/verbs/reply.ts` set them from the body.
3. `src/indexfile.ts`, `src/views.ts` and `src/feed.ts`: `tags`, and `withTag`.
4. `src/verbs/feed.ts` and `src/cli.ts`: `feed show --tag`, which the route
   takes as `?tag=`. `site/verbs.ts` says so.
5. The app: `app/web/TagPage.tsx` and `app/web/remarkTags.ts`, new, with
   `usePage.ts`, `App.tsx`, `parse.ts`, `Markdown.ts`, `Thread.tsx` and
   `Compose.tsx`.
6. Scenario 41 in `scripts/walkthrough.ts` and `docs/walkthrough.md`.
7. Tests: `test/tags.test.ts` and `app/web/TagPage.test.tsx`, new, and cases in
   those of the index, private items, the feed, the verbs, the addresses of
   pages, Markdown and accessibility.
8. `docs/plans/todo/tag-list.md`, the stub for what was left out.

What differs from the plan, and why:

1. The line under a text has every tag that nothing in the text links to, and
   not only those that are not in the body. A tag can be in the words of a link or
   the description of an image, and a text that is too long to format has no
   links. Nobody could press those tags otherwise. `Markdown.ts` shows the line,
   because only it knows what got a link.
2. The app finds the words to link with `writtenTags` and not with `tagsIn`: it
   has parsed the Markdown by then, so there is no code or address to leave out.
3. `tagsIn` also leaves out the address in a line such as `[bread]: #top`, and
   the title of a link.
4. The page of a tag has all its threads, whichever connections are chosen at
   the side. Choosing one leads to the feed, as from any page but the votes.
5. `App.tsx` moves the focus also when the link that was pressed is on the page
   that it hid. No link did that before.
